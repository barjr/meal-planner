import type { Product } from '@meal-planner/core';
import request from 'supertest';
import { createApp } from '../src/app';
import { isAllowedReturnUrl } from '../src/cart/routes';
import { MemorySessionStore } from '../src/cart/sessions';
import {
  KrogerSignInRequiredError,
  LiveKrogerCustomerClient,
  MockKrogerCustomerClient,
  type CustomerTokens,
} from '../src/kroger/customer';

const product = (id: string, krogerProductId: string | null): Product => ({
  id,
  name: `${id} name`,
  krogerProductId,
  searchTerm: id,
  packageSize: 1,
  unit: 'each',
  section: 'produce',
  isStaple: false,
  contains: [],
});

const catalog = [
  product('onion', '0000000004093'),
  product('spinach', '0001111079132'),
  product('saffron', null),
];

const RETURN = 'exp://192.168.1.20:8081/--/kroger-connected';
const REDIRECT = 'http://localhost:3000/kroger/callback';

function setup(krogerMode: 'mock' | 'live' = 'live') {
  const customer = new MockKrogerCustomerClient();
  const sessions = new MemorySessionStore();
  const app = createApp({
    kroger: {} as never,
    recipes: {} as never,
    prices: {} as never,
    products: { byIds: async (ids) => catalog.filter((p) => ids.includes(p.id)) },
    krogerMode,
    cart: { customer, sessions, redirectUri: REDIRECT },
  });
  return { app, customer, sessions };
}

/** Run the whole sign-in: connect, Kroger's redirect back, and the code handoff. */
async function signIn(app: ReturnType<typeof setup>['app']): Promise<string> {
  const start = await request(app).get('/kroger/connect').query({ returnTo: RETURN }).expect(302);
  const kroger = new URL(start.headers.location!);
  const back = await request(app)
    .get('/kroger/callback')
    .query(Object.fromEntries(kroger.searchParams))
    .expect(302);
  const toApp = new URL(back.headers.location!);
  expect(toApp.toString().startsWith(RETURN)).toBe(true);
  const code = toApp.searchParams.get('code')!;
  const res = await request(app).post('/kroger/session').send({ code }).expect(200);
  return res.body.sessionId;
}

describe('Kroger sign-in', () => {
  it('signs in and hands the app a session through a one-time code', async () => {
    const { app } = setup();
    const sessionId = await signIn(app);
    expect(sessionId).toMatch(/^[\w-]{40,}$/);
    const status = await request(app)
      .get('/kroger/session')
      .set('Authorization', `Bearer ${sessionId}`)
      .expect(200);
    expect(status.body).toEqual({ signedIn: true });
  });

  it('refuses to send shoppers anywhere but back into the app', async () => {
    const { app } = setup();
    await request(app)
      .get('/kroger/connect')
      .query({ returnTo: 'https://evil.example/steal' })
      .expect(400);
    expect(isAllowedReturnUrl('mealplanner://kroger-connected')).toBe(true);
    expect(isAllowedReturnUrl('http://localhost:8081/kroger')).toBe(true);
    expect(isAllowedReturnUrl('http://192.168.1.20:8081/')).toBe(false);
    expect(isAllowedReturnUrl('not a url')).toBe(false);
  });

  it('rejects an unknown state and a reused handoff code', async () => {
    const { app } = setup();
    await request(app).get('/kroger/callback').query({ state: 'nope', code: 'x' }).expect(400);
    const start = await request(app).get('/kroger/connect').query({ returnTo: RETURN });
    const kroger = new URL(start.headers.location!);
    const back = await request(app)
      .get('/kroger/callback')
      .query(Object.fromEntries(kroger.searchParams));
    const code = new URL(back.headers.location!).searchParams.get('code')!;
    await request(app).post('/kroger/session').send({ code }).expect(200);
    await request(app).post('/kroger/session').send({ code }).expect(400);
  });

  it('tells the app when the shopper cancels', async () => {
    const { app } = setup();
    const start = await request(app).get('/kroger/connect').query({ returnTo: RETURN });
    const state = new URL(start.headers.location!).searchParams.get('state')!;
    const back = await request(app)
      .get('/kroger/callback')
      .query({ state, error: 'access_denied' })
      .expect(302);
    expect(new URL(back.headers.location!).searchParams.get('error')).toBe('cancelled');
  });

  it('signs out', async () => {
    const { app } = setup();
    const sessionId = await signIn(app);
    await request(app)
      .delete('/kroger/session')
      .set('Authorization', `Bearer ${sessionId}`)
      .expect(204);
    const status = await request(app)
      .get('/kroger/session')
      .set('Authorization', `Bearer ${sessionId}`);
    expect(status.body).toEqual({ signedIn: false });
  });
});

describe('POST /cart', () => {
  it('adds matched products for pickup and reports the ones it skipped', async () => {
    const { app, customer } = setup();
    const sessionId = await signIn(app);
    const res = await request(app)
      .post('/cart')
      .set('Authorization', `Bearer ${sessionId}`)
      .send({
        items: [
          { productId: 'onion', quantity: 1 },
          { productId: 'spinach', quantity: 2 },
          { productId: 'onion', quantity: 1 },
          { productId: 'saffron', quantity: 1 },
        ],
      })
      .expect(200);
    expect(res.body).toEqual({
      added: 2,
      packages: 4,
      skipped: [
        {
          productId: 'saffron',
          name: 'saffron name',
          reason: 'not matched to a Kroger product yet',
        },
      ],
      modality: 'PICKUP',
      cartUrl: 'https://www.kroger.com/cart',
    });
    const [cart] = [...customer.carts.values()];
    expect(cart).toEqual([
      { upc: '0000000004093', quantity: 2, modality: 'PICKUP' },
      { upc: '0001111079132', quantity: 2, modality: 'PICKUP' },
    ]);
  });

  it('adds products found by a live Kroger search for a Discover recipe', async () => {
    const { app, customer } = setup();
    const sessionId = await signIn(app);
    const res = await request(app)
      .post('/cart')
      .set('Authorization', `Bearer ${sessionId}`)
      .send({ items: [{ productId: 'kroger:0005200004508', quantity: 1 }] })
      .expect(200);
    expect(res.body).toMatchObject({ added: 1, skipped: [] });
    expect([...customer.carts.values()][0]).toEqual([
      { upc: '0005200004508', quantity: 1, modality: 'PICKUP' },
    ]);
  });

  it('uses our own ids for unmatched products in mock mode', async () => {
    const { app } = setup('mock');
    const sessionId = await signIn(app);
    const res = await request(app)
      .post('/cart')
      .set('Authorization', `Bearer ${sessionId}`)
      .send({ items: [{ productId: 'saffron', quantity: 1 }] })
      .expect(200);
    expect(res.body).toMatchObject({ added: 1, skipped: [] });
  });

  it('needs a signed-in shopper', async () => {
    const { app } = setup();
    const body = { items: [{ productId: 'onion', quantity: 1 }] };
    await request(app).post('/cart').send(body).expect(401);
    await request(app).post('/cart').set('Authorization', 'Bearer made-up').send(body).expect(401);
  });

  it('refreshes an expired token, and signs out when Kroger refuses it', async () => {
    const { app, customer, sessions } = setup();
    const sessionId = await signIn(app);
    const [hash] = [...sessions.rows.keys()];
    sessions.rows.set(hash!, { ...sessions.rows.get(hash!)!, expiresAt: 0 });
    const body = { items: [{ productId: 'onion', quantity: 1 }] };
    await request(app)
      .post('/cart')
      .set('Authorization', `Bearer ${sessionId}`)
      .send(body)
      .expect(200);
    expect(sessions.rows.get(hash!)!.expiresAt).toBeGreaterThan(Date.now());

    jest.spyOn(customer, 'addToCart').mockRejectedValue(new KrogerSignInRequiredError());
    const res = await request(app)
      .post('/cart')
      .set('Authorization', `Bearer ${sessionId}`)
      .send(body)
      .expect(401);
    expect(res.body.error).toMatch(/Sign in again/);
    expect(sessions.rows.size).toBe(0);
  });

  it('validates the items', async () => {
    const { app } = setup();
    const sessionId = await signIn(app);
    await request(app)
      .post('/cart')
      .set('Authorization', `Bearer ${sessionId}`)
      .send({ items: [{ productId: 'onion', quantity: 0 }] })
      .expect(400);
  });
});

describe('LiveKrogerCustomerClient', () => {
  function live(handler: (url: URL, init: RequestInit) => { status?: number; body?: unknown }) {
    const calls: Array<{ url: URL; init: RequestInit }> = [];
    const fetchFn = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(String(input));
      calls.push({ url, init: init! });
      const { status = 200, body = {} } = handler(url, init!);
      return new Response(status === 204 ? null : JSON.stringify(body), { status });
    }) as typeof fetch;
    const client = new LiveKrogerCustomerClient({
      clientId: 'id',
      clientSecret: 's3cret',
      fetchFn,
      now: () => 1_000,
    });
    return { client, calls };
  }

  it('builds the authorize URL with the cart scope and PKCE', () => {
    const url = new URL(
      live(() => ({})).client.authorizeUrl({
        state: 'st',
        codeChallenge: 'ch',
        redirectUri: REDIRECT,
      }),
    );
    expect(url.origin + url.pathname).toBe('https://api.kroger.com/v1/connect/oauth2/authorize');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      scope: 'cart.basic:write profile.compact',
      response_type: 'code',
      client_id: 'id',
      redirect_uri: REDIRECT,
      state: 'st',
      code_challenge: 'ch',
      code_challenge_method: 'S256',
    });
    expect(url.toString()).not.toContain('s3cret');
  });

  it('exchanges a code and refreshes, keeping the old refresh token if none comes back', async () => {
    const { client, calls } = live((_url, init) => {
      const form = new URLSearchParams(String(init.body));
      return form.get('grant_type') === 'authorization_code'
        ? { body: { access_token: 'a1', refresh_token: 'r1', expires_in: 1800 } }
        : { body: { access_token: 'a2', expires_in: 1800 } };
    });
    const first: CustomerTokens = await client.exchangeCode('code', 'verifier', REDIRECT);
    expect(first).toEqual({ accessToken: 'a1', refreshToken: 'r1', expiresAt: 1_000 + 1_800_000 });
    const form = new URLSearchParams(String(calls[0]!.init.body));
    expect(Object.fromEntries(form)).toEqual({
      grant_type: 'authorization_code',
      code: 'code',
      redirect_uri: REDIRECT,
      code_verifier: 'verifier',
    });
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe(
      `Basic ${Buffer.from('id:s3cret').toString('base64')}`,
    );
    expect(await client.refresh('r1')).toMatchObject({ accessToken: 'a2', refreshToken: 'r1' });
  });

  it('adds to the cart with PUT /cart/add and the modality on each item', async () => {
    const { client, calls } = live(() => ({ status: 204 }));
    await client.addToCart('tok', [{ upc: '0000000004093', quantity: 2 }], 'PICKUP');
    expect(calls[0]!.url.pathname).toBe('/v1/cart/add');
    expect(calls[0]!.init.method).toBe('PUT');
    expect((calls[0]!.init.headers as Record<string, string>).Authorization).toBe('Bearer tok');
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({
      items: [{ upc: '0000000004093', quantity: 2, modality: 'PICKUP' }],
    });
  });

  it('asks for a new sign-in on a 401', async () => {
    const { client } = live(() => ({ status: 401 }));
    await expect(client.addToCart('tok', [{ upc: '1', quantity: 1 }], 'PICKUP')).rejects.toThrow(
      KrogerSignInRequiredError,
    );
  });
});
