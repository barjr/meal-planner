import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { RecipeImportError } from './recipeImport';

/**
 * Fetches one public web page for "Import from link", safely.
 *
 * The URL comes from a user, so the server must not be tricked into reading its own
 * network (localhost, the cloud metadata address, a private database). Every address
 * a hostname resolves to is checked when the connection is made, not before, so a
 * DNS answer can't change between the check and the request. Redirects are followed
 * by hand and each hop is checked the same way. Pages are capped in size and time.
 */

export interface FetchedPage {
  html: string;
  /** Where the page actually came from, after redirects. */
  finalUrl: string;
}

export type FetchPage = (url: string) => Promise<FetchedPage>;

/** True for loopback, private, link-local, carrier-NAT, multicast and other non-public addresses. */
export function isPrivateAddress(address: string): boolean {
  if (net.isIPv4(address)) {
    const [a, b] = address.split('.').map(Number) as [number, number, number, number];
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  if (net.isIPv6(address)) {
    const v = address.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v);
    if (mapped) return isPrivateAddress(mapped[1]!);
    return (
      v === '::' ||
      v === '::1' ||
      /^f[cd]/.test(v) || // unique local fc00::/7
      /^fe[89ab]/.test(v) || // link-local fe80::/10
      /^ff/.test(v) || // multicast
      v.startsWith('64:ff9b:') || // NAT64 can reach IPv4 private space
      v.startsWith('::ffff:') // other mapped forms
    );
  }
  return true;
}

/** Checks a pasted link before anything is fetched. */
export function validatePublicUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new RecipeImportError('That doesn’t look like a web link. Paste the full address.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:')
    throw new RecipeImportError('Only http and https links can be imported.');
  if (url.username || url.password)
    throw new RecipeImportError('Links with a login can’t be imported.');
  if (url.port && url.port !== '80' && url.port !== '443')
    throw new RecipeImportError('Only links on the standard web ports can be imported.');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  )
    throw new RecipeImportError('That link points to a private address.');
  if (net.isIP(host) && isPrivateAddress(host))
    throw new RecipeImportError('That link points to a private address.');
  url.hash = '';
  return url;
}

type LookupFn = typeof dns.lookup;

/** A dns.lookup that refuses to hand back any non-public address. */
export function publicOnlyLookup(lookup: LookupFn = dns.lookup): LookupFn {
  const guarded = (
    hostname: string,
    options: dns.LookupOptions | number | ((...args: unknown[]) => void),
    callback?: (...args: unknown[]) => void,
  ) => {
    const cb = (typeof options === 'function' ? options : callback)!;
    const opts: dns.LookupOptions =
      typeof options === 'object'
        ? options
        : typeof options === 'number'
          ? { family: options }
          : {};
    lookup(hostname, { ...opts, all: true }, (err, addresses) => {
      if (err) return cb(err);
      const list = addresses as dns.LookupAddress[];
      if (!list.length || list.some((a) => isPrivateAddress(a.address))) {
        return cb(new RecipeImportError('That link points to a private address.'));
      }
      if (opts.all) return cb(null, list);
      cb(null, list[0]!.address, list[0]!.family);
    });
  };
  return guarded as unknown as LookupFn;
}

export interface SafeFetchOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  lookup?: LookupFn;
}

function getOnce(url: URL, opts: Required<SafeFetchOptions>) {
  return new Promise<{ status: number; location?: string; type: string; body: string }>(
    (resolve, reject) => {
      const client = url.protocol === 'https:' ? https : http;
      const host = url.hostname.replace(/^\[|\]$/g, '');
      const req = client.request(
        url,
        {
          method: 'GET',
          lookup: net.isIP(host) ? undefined : publicOnlyLookup(opts.lookup),
          headers: {
            // A plain, honest client name; no contact details.
            'User-Agent': 'MealPlannerRecipeImport/1.0 (single page, user requested)',
            Accept: 'text/html,application/xhtml+xml',
            'Accept-Encoding': 'identity',
          },
          timeout: opts.timeoutMs,
        },
        (res) => {
          const status = res.statusCode ?? 0;
          const type = String(res.headers['content-type'] ?? '');
          if (status >= 300 && status < 400) {
            res.resume();
            return resolve({ status, location: res.headers.location, type, body: '' });
          }
          const chunks: Buffer[] = [];
          let size = 0;
          res.on('data', (c: Buffer) => {
            size += c.length;
            if (size > opts.maxBytes) {
              req.destroy(new RecipeImportError('That page is too large to import.'));
              return;
            }
            chunks.push(c);
          });
          res.on('end', () =>
            resolve({ status, type, body: Buffer.concat(chunks).toString('utf8') }),
          );
          res.on('error', reject);
        },
      );
      req.on('timeout', () =>
        req.destroy(new RecipeImportError('That site took too long to answer.')),
      );
      req.on('error', reject);
      req.end();
    },
  );
}

export function createSafeFetch(options: SafeFetchOptions = {}): FetchPage {
  const opts: Required<SafeFetchOptions> = {
    timeoutMs: options.timeoutMs ?? 8000,
    maxBytes: options.maxBytes ?? 3 * 1024 * 1024,
    maxRedirects: options.maxRedirects ?? 4,
    lookup: options.lookup ?? dns.lookup,
  };
  return async (raw) => {
    let url = validatePublicUrl(raw);
    for (let hop = 0; hop <= opts.maxRedirects; hop++) {
      let res;
      try {
        res = await getOnce(url, opts);
      } catch (err) {
        if (err instanceof RecipeImportError) throw err;
        throw new RecipeImportError('We couldn’t reach that site. Check the link and try again.');
      }
      if (res.location !== undefined) {
        url = validatePublicUrl(new URL(res.location, url).toString());
        continue;
      }
      if (res.status === 401 || res.status === 403 || res.status === 429)
        throw new RecipeImportError(
          'That site didn’t let us read the page. Try adding the recipe by hand.',
        );
      if (res.status < 200 || res.status >= 300)
        throw new RecipeImportError(`That page couldn’t be loaded (error ${res.status}).`);
      if (!/html/i.test(res.type))
        throw new RecipeImportError('That link isn’t a web page with a recipe.');
      return { html: res.body, finalUrl: url.toString() };
    }
    throw new RecipeImportError('That link redirects too many times.');
  };
}
