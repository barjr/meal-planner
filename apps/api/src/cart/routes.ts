import type { Product } from '@meal-planner/core';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  KrogerSignInRequiredError,
  type CartItem,
  type KrogerCustomerClient,
} from '../kroger/customer';
import { newSecret, type SessionStore } from './sessions';

export interface CartDeps {
  customer: KrogerCustomerClient;
  sessions: SessionStore;
  /** Our /kroger/callback URL, exactly as registered with Kroger. */
  redirectUri: string;
  products: { byIds(ids: readonly string[]): Promise<Product[]> };
  /** In mock mode, products without a Kroger id use our own id. */
  krogerMode: 'mock' | 'live';
  now?: () => number;
}

/** Where the cart lives on kroger.com, for the "open your cart" link. */
export const KROGER_CART_URL = 'https://www.kroger.com/cart';

/**
 * Only send shoppers back into our own app (Expo Go, a dev build, or the web preview
 * on this machine), never to an arbitrary site.
 */
export function isAllowedReturnUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (['exp:', 'exps:', 'mealplanner:'].includes(u.protocol)) return true;
    return u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname);
  } catch {
    return false;
  }
}

const withParams = (url: string, params: Record<string, string>) => {
  const u = new URL(url);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u.toString();
};

const TEN_MINUTES = 10 * 60_000;

const cartBody = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().int().min(1).max(50),
      }),
    )
    .min(1)
    .max(200),
  modality: z.enum(['PICKUP', 'DELIVERY']).default('PICKUP'),
});

type Route = (req: Request, res: Response) => Promise<unknown>;
const route = (fn: Route) => (req: Request, res: Response, next: NextFunction) => {
  fn(req, res).catch(next);
};

function bearer(req: Request): string | null {
  const m = /^Bearer (.+)$/.exec(req.get('authorization') ?? '');
  return m ? m[1]! : null;
}

/**
 * Sign in with Kroger and send the shopping list to the shopper's cart.
 *
 *   GET  /kroger/connect?returnTo=   starts sign-in in the phone's browser
 *   GET  /kroger/callback            Kroger sends the shopper back here
 *   POST /kroger/session {code}      the app swaps a one-time code for a session id
 *   GET  /kroger/session             is this session still signed in?
 *   DELETE /kroger/session           sign out
 *   POST /cart {items}               add items to the shopper's Kroger cart
 *
 * The one-time code keeps the long-lived session id out of browser history.
 */
export function cartRouter(deps: CartDeps): express.Router {
  const router = express.Router();
  const now = deps.now ?? Date.now;
  const pending = new Map<string, { verifier: string; returnTo: string; at: number }>();
  const handoffs = new Map<string, { sessionId: string; at: number }>();
  const sweep = () => {
    for (const [k, v] of pending) if (now() - v.at > TEN_MINUTES) pending.delete(k);
    for (const [k, v] of handoffs) if (now() - v.at > TEN_MINUTES) handoffs.delete(k);
  };

  router.get('/kroger/connect', (req, res) => {
    sweep();
    const returnTo = String(req.query.returnTo ?? '');
    if (!isAllowedReturnUrl(returnTo)) {
      return void res.status(400).json({ error: 'returnTo must be a link back into the app' });
    }
    const state = newSecret();
    const verifier = newSecret();
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    pending.set(state, { verifier, returnTo, at: now() });
    res.redirect(
      deps.customer.authorizeUrl({
        state,
        codeChallenge: challenge,
        redirectUri: deps.redirectUri,
      }),
    );
  });

  router.get(
    '/kroger/callback',
    route(async (req, res) => {
      const state = String(req.query.state ?? '');
      const started = pending.get(state);
      pending.delete(state);
      if (!started || now() - started.at > TEN_MINUTES) {
        return void res
          .status(400)
          .send('This Kroger sign-in link has expired. Go back to the app and try again.');
      }
      const code = req.query.code;
      if (typeof code !== 'string' || !code) {
        // The shopper said no, or Kroger reported an error.
        return void res.redirect(withParams(started.returnTo, { error: 'cancelled' }));
      }
      try {
        const tokens = await deps.customer.exchangeCode(code, started.verifier, deps.redirectUri);
        const sessionId = await deps.sessions.create(tokens);
        const handoff = newSecret();
        handoffs.set(handoff, { sessionId, at: now() });
        res.redirect(withParams(started.returnTo, { code: handoff }));
      } catch (err) {
        if (!(err instanceof KrogerSignInRequiredError)) console.error(err);
        res.redirect(withParams(started.returnTo, { error: 'failed' }));
      }
    }),
  );

  router.post('/kroger/session', (req, res) => {
    const code = z.object({ code: z.string().min(1) }).parse(req.body).code;
    const h = handoffs.get(code);
    handoffs.delete(code);
    if (!h || now() - h.at > TEN_MINUTES) {
      return void res.status(400).json({ error: 'Sign-in expired. Try again.' });
    }
    res.json({ sessionId: h.sessionId });
  });

  router.get(
    '/kroger/session',
    route(async (req, res) => {
      const id = bearer(req);
      res.json({ signedIn: !!id && !!(await deps.sessions.get(id)) });
    }),
  );

  router.delete(
    '/kroger/session',
    route(async (req, res) => {
      const id = bearer(req);
      if (id) await deps.sessions.delete(id);
      res.status(204).end();
    }),
  );

  router.post(
    '/cart',
    route(async (req, res) => {
      const sessionId = bearer(req);
      const body = cartBody.parse(req.body);
      const tokens = sessionId ? await deps.sessions.get(sessionId) : null;
      if (!sessionId || !tokens) {
        return void res.status(401).json({ error: 'Sign in to Kroger first.' });
      }

      // Same product twice (e.g. a substitute): add the quantities together.
      const wanted = new Map<string, number>();
      for (const i of body.items)
        wanted.set(i.productId, (wanted.get(i.productId) ?? 0) + i.quantity);
      const products = new Map(
        (await deps.products.byIds([...wanted.keys()])).map((p) => [p.id, p]),
      );

      const items: CartItem[] = [];
      const skipped: Array<{ productId: string; name: string | null; reason: string }> = [];
      for (const [productId, quantity] of wanted) {
        // Products found by a live Kroger search for a Discover recipe carry their UPC.
        if (productId.startsWith('kroger:')) {
          items.push({ upc: productId.slice('kroger:'.length), quantity });
          continue;
        }
        const p = products.get(productId);
        const upc = p?.krogerProductId ?? (deps.krogerMode === 'mock' && p ? p.id : null);
        if (!p) skipped.push({ productId, name: null, reason: 'unknown product' });
        else if (!upc)
          skipped.push({ productId, name: p.name, reason: 'not matched to a Kroger product yet' });
        else items.push({ upc, quantity });
      }

      if (items.length) {
        let access = tokens.accessToken;
        const refresh = async () => {
          if (!tokens.refreshToken) throw new KrogerSignInRequiredError();
          const fresh = await deps.customer.refresh(tokens.refreshToken);
          await deps.sessions.update(sessionId, fresh);
          access = fresh.accessToken;
        };
        try {
          // Refresh a minute early so the token can't expire mid-request.
          if (tokens.expiresAt - 60_000 <= now()) await refresh();
          try {
            await deps.customer.addToCart(access, items, body.modality);
          } catch (err) {
            if (!(err instanceof KrogerSignInRequiredError)) throw err;
            await refresh();
            await deps.customer.addToCart(access, items, body.modality);
          }
        } catch (err) {
          if (err instanceof KrogerSignInRequiredError) {
            await deps.sessions.delete(sessionId);
            return void res
              .status(401)
              .json({ error: 'Your Kroger sign-in expired. Sign in again.' });
          }
          throw err;
        }
      }

      res.json({
        added: items.length,
        packages: items.reduce((n, i) => n + i.quantity, 0),
        skipped,
        modality: body.modality,
        cartUrl: KROGER_CART_URL,
      });
    }),
  );

  return router;
}
