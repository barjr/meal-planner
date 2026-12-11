import request from 'supertest';
import { createApp, type AppDeps } from '../src/app';
import { dietFilters, SpoonacularClient, toRecipe } from '../src/discover/spoonacular';

/** A fetch stand-in for Spoonacular that records each request. */
function fakeSpoonacular(status = 200) {
  const calls: Array<{ url: URL; headers: Record<string, string> }> = [];
  const fn = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
    const body = url.pathname.endsWith('/complexSearch')
      ? {
          results: [{ id: 715538, title: 'Bruschetta pasta', image: 'https://img/715538.jpg' }],
          totalResults: 1,
        }
      : url.pathname === '/recipes/404/information'
        ? null
        : information;
    const code = url.pathname === '/recipes/404/information' ? 404 : status;
    return new Response(JSON.stringify(body), { status: code });
  }) as typeof fetch;
  return { fn, calls };
}

const information = {
  id: 715538,
  title: 'Bruschetta pasta',
  image: 'https://img/715538.jpg',
  servings: 4,
  readyInMinutes: 35,
  sourceName: 'Example Kitchen',
  sourceUrl: 'https://example.com/bruschetta-pasta',
  diets: ['vegetarian'],
  extendedIngredients: [{ original: '1 lb penne' }, { original: '4 roma tomatoes, diced' }],
  analyzedInstructions: [
    { steps: [{ step: 'Boil the pasta.' }, { step: ' Toss with tomatoes. ' }] },
  ],
  nutrition: {
    nutrients: [
      { name: 'Calories', amount: 512.4 },
      { name: 'Fat', amount: 12 },
    ],
  },
};

function appWith(discover?: AppDeps['discover']) {
  const unused = {} as never;
  return createApp({
    kroger: unused,
    recipes: unused,
    prices: unused,
    products: unused,
    krogerMode: 'mock',
    discover,
  });
}

describe('GET /discover', () => {
  it('searches Spoonacular with the key in a header, never the URL', async () => {
    const f = fakeSpoonacular();
    const app = appWith(new SpoonacularClient('secret-key', { fetchFn: f.fn }));
    const res = await request(app)
      .get('/discover?query=pasta&diets=vegan,gluten-free&offset=10')
      .expect(200);
    expect(res.body).toEqual({
      results: [{ id: 715538, title: 'Bruschetta pasta', image: 'https://img/715538.jpg' }],
      total: 1,
      offset: 10,
    });
    const { url, headers } = f.calls[0]!;
    expect(url.pathname).toBe('/recipes/complexSearch');
    expect(url.searchParams.get('query')).toBe('pasta');
    expect(url.searchParams.get('diet')).toBe('vegan');
    expect(url.searchParams.get('intolerances')).toBe('gluten');
    expect(url.searchParams.get('offset')).toBe('10');
    expect(url.toString()).not.toContain('secret-key');
    expect(headers['x-api-key']).toBe('secret-key');
  });

  it('rejects a too-short query', async () => {
    const app = appWith(new SpoonacularClient('k', { fetchFn: fakeSpoonacular().fn }));
    await request(app).get('/discover?query=a').expect(400);
  });

  it('explains when discovery is not set up', async () => {
    const res = await request(appWith(new SpoonacularClient(undefined))).get(
      '/discover?query=pasta',
    );
    expect(res.status).toBe(503);
    expect(res.body.error).toMatch(/not set up/);
    await request(appWith(undefined)).get('/discover?query=pasta').expect(503);
  });

  it('says when the daily limit is used up', async () => {
    const app = appWith(new SpoonacularClient('k', { fetchFn: fakeSpoonacular(402).fn }));
    const res = await request(app).get('/discover?query=pasta').expect(429);
    expect(res.body.error).toMatch(/limit/);
  });
});

describe('GET /discover/:id', () => {
  it('returns the recipe with its source credit and calories per serving', async () => {
    const f = fakeSpoonacular();
    const app = appWith(new SpoonacularClient('k', { fetchFn: f.fn }));
    const res = await request(app).get('/discover/715538').expect(200);
    expect(res.body.recipe).toEqual({
      id: 715538,
      title: 'Bruschetta pasta',
      image: 'https://img/715538.jpg',
      servings: 4,
      readyInMinutes: 35,
      caloriesPerServing: 512,
      ingredients: ['1 lb penne', '4 roma tomatoes, diced'],
      steps: ['Boil the pasta.', 'Toss with tomatoes.'],
      sourceName: 'Example Kitchen',
      sourceUrl: 'https://example.com/bruschetta-pasta',
      diets: ['vegetarian'],
    });
    expect(f.calls[0]!.url.searchParams.get('includeNutrition')).toBe('true');
  });

  it('404s on an unknown recipe and 400s on a bad id', async () => {
    const app = appWith(new SpoonacularClient('k', { fetchFn: fakeSpoonacular().fn }));
    await request(app).get('/discover/404').expect(404);
    await request(app).get('/discover/abc').expect(400);
  });
});

describe('spoonacular helpers', () => {
  it('maps our diet tags to Spoonacular filters', () => {
    expect(dietFilters(['vegetarian', 'nut-free', 'pork-free'])).toEqual({
      diet: 'vegetarian',
      intolerances: 'peanut,tree nut',
      excludeIngredients: 'pork,bacon,ham,sausage',
    });
    expect(dietFilters([])).toEqual({});
  });

  it('copes with a sparse recipe', () => {
    expect(toRecipe({ id: 1, title: 'Toast' })).toMatchObject({
      servings: 1,
      caloriesPerServing: null,
      ingredients: [],
      steps: [],
      sourceUrl: null,
    });
  });
});
