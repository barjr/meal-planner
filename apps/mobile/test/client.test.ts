import { ApiError, apiBaseUrl, createApi } from '../src/api/client';

function respond(status: number, body: unknown) {
  return jest.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));
}

describe('apiBaseUrl', () => {
  const original = process.env.EXPO_PUBLIC_API_URL;
  afterEach(() => {
    process.env.EXPO_PUBLIC_API_URL = original;
  });

  it('uses EXPO_PUBLIC_API_URL when set, without a trailing slash', () => {
    process.env.EXPO_PUBLIC_API_URL = 'https://api.example.com/';
    expect(apiBaseUrl()).toBe('https://api.example.com');
  });

  it('falls back to port 3000 on the development host', () => {
    delete process.env.EXPO_PUBLIC_API_URL;
    expect(apiBaseUrl()).toMatch(/^http:\/\/[^/]+:3000$/);
  });
});

describe('createApi', () => {
  it('posts JSON to /plans', async () => {
    const fetchFn = respond(200, { selection: {}, plan: {} });
    const api = createApi('http://x', fetchFn);
    await api.createPlan({ locationId: 'L', budgetCents: 100, members: [], ownedStaples: [] });
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('http://x/plans');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body)).toEqual({
      locationId: 'L',
      budgetCents: 100,
      members: [],
      ownedStaples: [],
    });
  });

  it('sends the selection and slot for swap options', async () => {
    const fetchFn = respond(200, { options: [{ recipeId: 'a' }] });
    const api = createApi('http://x', fetchFn);
    const sel = { breakfast: [], lunch: [], dinner: [], snack: [] };
    const options = await api.swapOptions(
      { locationId: 'L', budgetCents: 1, members: [], ownedStaples: [] },
      sel,
      {
        day: 2,
        meal: 'dinner',
      },
    );
    expect(options).toEqual([{ recipeId: 'a' }]);
    expect(JSON.parse(fetchFn.mock.calls[0][1].body)).toMatchObject({
      selection: sel,
      slot: { day: 2, meal: 'dinner' },
    });
  });

  it('searches recipes with diets and fetches one by id', async () => {
    const fetchFn = respond(200, { results: [], total: 0, offset: 10 });
    const api = createApi('http://x', fetchFn);
    await api.searchRecipes('chicken soup', ['vegan', 'nut-free'], 10);
    expect(fetchFn.mock.calls[0][0]).toBe(
      'http://x/discover?query=chicken+soup&offset=10&diets=vegan%2Cnut-free',
    );
    const one = respond(200, { recipe: { id: 5 } });
    expect(await createApi('http://x', one).getDiscoverRecipe(5)).toEqual({ id: 5 });
    expect(one.mock.calls[0][0]).toBe('http://x/discover/5');
  });

  it('sends the Kroger session as a bearer token when adding to the cart', async () => {
    const fetchFn = respond(200, { added: 1 });
    const api = createApi('http://x', fetchFn);
    await api.addToCart('sess', [{ productId: 'onion', quantity: 2 }]);
    const [url, init] = fetchFn.mock.calls[0];
    expect(url).toBe('http://x/cart');
    expect(init.method).toBe('POST');
    expect(init.headers.Authorization).toBe('Bearer sess');
    expect(JSON.parse(init.body)).toEqual({
      items: [{ productId: 'onion', quantity: 2 }],
      modality: 'PICKUP',
    });
    expect(api.krogerConnectUrl('exp://h/--/kroger-connected')).toBe(
      'http://x/kroger/connect?returnTo=exp%3A%2F%2Fh%2F--%2Fkroger-connected',
    );
  });

  it('encodes the ZIP code in the store search', async () => {
    const fetchFn = respond(200, { stores: [] });
    await createApi('http://x', fetchFn).findStores('45202');
    expect(fetchFn.mock.calls[0][0]).toBe('http://x/stores?zip=45202&limit=10');
  });

  it("surfaces the server's error message", async () => {
    const api = createApi('http://x', respond(422, { error: 'No breakfast recipes fit' }));
    await expect(api.getRecipe('x')).rejects.toMatchObject({
      message: 'No breakfast recipes fit',
      status: 422,
    });
  });

  it('explains when the server is unreachable', async () => {
    const api = createApi(
      'http://x',
      jest.fn().mockRejectedValue(new TypeError('Network request failed')),
    );
    const err = await api.findStores('45202').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.message).toMatch(/Can't reach the planner server at http:\/\/x/);
  });
});
