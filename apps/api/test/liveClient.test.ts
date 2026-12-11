import { KrogerApiError } from '../src/kroger';
import { LiveKrogerClient, PRODUCT_BATCH_SIZE, toQuote } from '../src/kroger/liveClient';

interface Call {
  url: string;
  init?: RequestInit;
}

/** A fetch stand-in that answers token and API requests from a script. */
function fakeFetch(handler: (url: URL, init?: RequestInit) => { status?: number; body: unknown }) {
  const calls: Call[] = [];
  const fn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, init });
    const { status = 200, body } = handler(new URL(url), init);
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
  return { fn, calls };
}

const token = { body: { access_token: 'tok-1', expires_in: 1800 } };

function client(handler: Parameters<typeof fakeFetch>[0], now = () => 0) {
  const f = fakeFetch(handler);
  const c = new LiveKrogerClient({ clientId: 'id', clientSecret: 's3cret', fetchFn: f.fn, now });
  return { c, calls: f.calls };
}

describe('LiveKrogerClient auth', () => {
  it('uses client credentials with HTTP Basic auth and the product.compact scope', async () => {
    const { c, calls } = client((url) =>
      url.pathname.endsWith('/token') ? token : { body: { data: [] } },
    );
    await c.findStores('45202');
    const auth = calls[0]!;
    expect(auth.url).toBe('https://api.kroger.com/v1/connect/oauth2/token');
    expect((auth.init!.headers as Record<string, string>).Authorization).toBe(
      `Basic ${Buffer.from('id:s3cret').toString('base64')}`,
    );
    expect(String(auth.init!.body)).toBe('grant_type=client_credentials&scope=product.compact');
    expect((calls[1]!.init!.headers as Record<string, string>).Authorization).toBe('Bearer tok-1');
  });

  it('never puts the client secret in a URL', async () => {
    const { c, calls } = client((url) =>
      url.pathname.endsWith('/token') ? token : { body: { data: [] } },
    );
    await c.findStores('45202');
    expect(calls.every((call) => !call.url.includes('s3cret'))).toBe(true);
  });

  it('reuses the token until shortly before it expires', async () => {
    let t = 0;
    const { c, calls } = client(
      (url) => (url.pathname.endsWith('/token') ? token : { body: { data: [] } }),
      () => t,
    );
    await c.findStores('45202');
    t = 1000 * 1000; // 1,000 s later: still valid
    await c.findStores('45202');
    t = 1750 * 1000; // inside the 60 s safety margin
    await c.findStores('45202');
    expect(calls.filter((x) => x.url.endsWith('/token'))).toHaveLength(2);
  });

  it('refreshes the token and retries once on a 401', async () => {
    let apiCalls = 0;
    const { c, calls } = client((url) => {
      if (url.pathname.endsWith('/token')) return token;
      apiCalls += 1;
      return apiCalls === 1 ? { status: 401, body: {} } : { body: { data: [] } };
    });
    await expect(c.findStores('45202')).resolves.toEqual([]);
    expect(calls.filter((x) => x.url.endsWith('/token'))).toHaveLength(2);
  });

  it('raises a KrogerApiError when auth fails', async () => {
    const { c } = client(() => ({ status: 400, body: { error: 'invalid_client' } }));
    await expect(c.findStores('45202')).rejects.toBeInstanceOf(KrogerApiError);
  });
});

describe('LiveKrogerClient endpoints', () => {
  it('finds stores near a ZIP and maps the address', async () => {
    const { c, calls } = client((url) =>
      url.pathname.endsWith('/token')
        ? token
        : {
            body: {
              data: [
                {
                  locationId: '01400943',
                  chain: 'KROGER',
                  name: 'Kroger',
                  address: {
                    addressLine1: '1 Main',
                    city: 'Cincinnati',
                    state: 'OH',
                    zipCode: '45202',
                  },
                },
              ],
            },
          },
    );
    const stores = await c.findStores('45202', 5);
    expect(stores).toEqual([
      {
        locationId: '01400943',
        chain: 'KROGER',
        name: 'Kroger',
        address: { line1: '1 Main', city: 'Cincinnati', state: 'OH', zipCode: '45202' },
      },
    ]);
    const url = new URL(calls[1]!.url);
    expect(url.pathname).toBe('/v1/locations');
    expect(url.searchParams.get('filter.zipCode.near')).toBe('45202');
    expect(url.searchParams.get('filter.limit')).toBe('5');
  });

  it('searches products with shelf prices and unit prices at a store', async () => {
    const { c, calls } = client((url) =>
      url.pathname.endsWith('/token')
        ? token
        : {
            body: {
              data: [
                {
                  productId: '0001111060903',
                  description: 'Kroger Dry Lentils',
                  brand: 'Kroger',
                  items: [{ size: '16 oz', price: { regular: 1.49, promo: 0 } }],
                },
                {
                  productId: '0003940001806',
                  description: 'Name Brand Lentils',
                  brand: 'Other',
                  items: [{ size: '1 bunch', price: { regular: 2.29, promo: 1.99 } }],
                },
              ],
            },
          },
    );
    const items = await c.searchProducts('lentils', '01400943', 10);
    expect(items[0]).toEqual({
      krogerProductId: '0001111060903',
      description: 'Kroger Dry Lentils',
      brand: 'Kroger',
      size: '16 oz',
      priceCents: 149,
      pricePerUnit: { cents: 9.3, per: 'oz' },
    });
    // Promo price wins; a size we can't read has no unit price.
    expect(items[1]).toMatchObject({ priceCents: 199, pricePerUnit: null });
    const url = new URL(calls[1]!.url);
    expect(url.searchParams.get('filter.locationId')).toBe('01400943');
    expect(url.searchParams.get('filter.limit')).toBe('10');
  });

  it(`batches product lookups ${PRODUCT_BATCH_SIZE} at a time and marks missing products`, async () => {
    const ids = Array.from({ length: PRODUCT_BATCH_SIZE + 3 }, (_, i) => `p${i}`);
    const { c, calls } = client((url) => {
      if (url.pathname.endsWith('/token')) return token;
      const requested = url.searchParams.get('filter.productId')!.split(',');
      // Pretend the store doesn't carry p1.
      const data = requested
        .filter((id) => id !== 'p1')
        .map((productId) => ({
          productId,
          items: [{ price: { regular: 1.99 }, inventory: { stockLevel: 'HIGH' } }],
        }));
      return { body: { data } };
    });
    const quotes = await c.getQuotes(ids, 'L1');
    const apiCalls = calls.filter((x) => x.url.includes('/products'));
    expect(apiCalls).toHaveLength(2);
    expect(new URL(apiCalls[0]!.url).searchParams.get('filter.locationId')).toBe('L1');
    expect(quotes).toHaveLength(ids.length);
    expect(quotes[0]).toMatchObject({ found: true, regularPriceCents: 199, stock: 'in-stock' });
    expect(quotes[1]).toMatchObject({ found: false });
  });

  it('raises a KrogerApiError on a server error', async () => {
    const { c } = client((url) =>
      url.pathname.endsWith('/token') ? token : { status: 503, body: {} },
    );
    await expect(c.getQuotes(['p1'], 'L1')).rejects.toMatchObject({ status: 503 });
  });
});

describe('toQuote', () => {
  it.each([
    ['HIGH', 'in-stock'],
    ['LOW', 'low'],
    ['TEMPORARILY_OUT_OF_STOCK', 'out-of-stock'],
    [undefined, 'unknown'],
  ] as const)('maps stock level %p to %p', (level, expected) => {
    const q = toQuote('x', {
      productId: 'x',
      items: [{ price: { regular: 1 }, inventory: level ? { stockLevel: level } : undefined }],
    });
    expect(q.stock).toBe(expected);
  });

  it('converts dollars to cents and treats a zero promo as no promo', () => {
    const q = toQuote('x', { productId: 'x', items: [{ price: { regular: 3.49, promo: 0 } }] });
    expect(q).toMatchObject({ regularPriceCents: 349, promoPriceCents: null });
  });
});
