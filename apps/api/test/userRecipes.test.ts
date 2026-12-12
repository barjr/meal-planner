import type { Product } from '@meal-planner/core';
import { buildIngredients, quantityFor } from '../src/userRecipes/buildRecipe';
import {
  aisleHint,
  cleanName,
  estimateGrams,
  parseIngredientLine,
  parseNumber,
  toMatchable,
} from '../src/userRecipes/ingredientLine';
import {
  estimateNutrition,
  NutritionUnavailableError,
  UsdaFoodLookup,
  type FoodLookup,
} from '../src/userRecipes/nutrition';
import { slugify } from '../src/userRecipes/pgUserRecipeStore';
import {
  extractRecipe,
  parseDuration,
  parseYield,
  plainText,
  RecipeImportError,
} from '../src/userRecipes/recipeImport';
import {
  createSafeFetch,
  isPrivateAddress,
  type RawResponse,
  publicOnlyLookup,
  validatePublicUrl,
} from '../src/userRecipes/safeFetch';

const product = (
  id: string,
  searchTerm: string,
  packageSize: number,
  unit: Product['unit'],
  extra: Partial<Product> = {},
): Product => ({
  id,
  name: searchTerm,
  krogerProductId: null,
  searchTerm,
  packageSize,
  unit,
  section: 'pantry',
  isStaple: false,
  contains: [],
  ...extra,
});

describe('parseIngredientLine', () => {
  it.each([
    ['2 cups milk', 2, 'cup', 'milk'],
    ['1 1/2 cups chopped yellow onion, divided', 1.5, 'cup', 'yellow onion'],
    ['1½ tbsp extra-virgin olive oil', 1.5, 'tbsp', 'extra-virgin olive oil'],
    ['½ tsp kosher salt', 0.5, 'tsp', 'kosher salt'],
    ['3 large eggs, beaten', 3, '', 'eggs'],
    ['2-3 cloves garlic, minced', 3, 'clove', 'garlic'],
    ['1 lb boneless skinless chicken breasts', 1, 'lb', 'chicken breasts'],
    ['8 oz. spaghetti', 8, 'oz', 'spaghetti'],
    ['1 (15 ounce) can black beans, rinsed and drained', 15, 'oz', 'black beans'],
    ['2 (14.5 oz) cans diced tomatoes', 29, 'oz', 'tomatoes'],
    ['1 T butter', 1, 'tbsp', 'butter'],
    ['1 t cumin', 1, 'tsp', 'cumin'],
    ['Salt and pepper to taste', 0, '', 'salt and pepper'],
    ['1 cup fresh spinach (packed)', 1, 'cup', 'spinach'],
    ['2 tablespoons soy sauce or tamari', 2, 'tbsp', 'soy sauce'],
    ['• 4 cups low-sodium chicken broth', 4, 'cup', 'low-sodium chicken broth'],
    ['1 cup rice for serving', 1, 'cup', 'rice'],
    ['250 g greek yogurt', 250, 'g', 'greek yogurt'],
    ['a pinch of red pepper flakes', 1, 'pinch', 'red pepper flakes'],
    ['1 can coconut milk', 1, 'can', 'coconut milk'],
    ['2 boneless, skinless chicken breasts', 2, '', 'chicken breasts'],
    ['1 large, ripe avocado', 1, '', 'ripe avocado'],
    ['1 pound boneless, skinless chicken thighs', 1, 'lb', 'chicken thighs'],
  ])('%s', (line, amount, unit, name) => {
    const p = parseIngredientLine(line);
    expect(p.amount).toBeCloseTo(amount);
    expect(p.unit).toBe(unit);
    expect(p.name).toBe(name);
  });

  it('keeps the original line', () => {
    expect(parseIngredientLine('  2  cups   milk ').original).toBe('2 cups milk');
  });

  it('does not take a name that starts like a unit for a unit', () => {
    const p = parseIngredientLine('2 carrots');
    expect(p.unit).toBe('');
    expect(p.name).toBe('carrots');
  });

  it('parses numbers in every written form', () => {
    expect(parseNumber('1 1/2')).toBe(1.5);
    expect(parseNumber('3/4')).toBe(0.75);
    expect(parseNumber('.5')).toBe(0.5);
    expect(parseNumber('1/0')).toBe(0);
    expect(parseNumber('abc')).toBe(0);
  });

  it('cleans names of notes and prep words', () => {
    expect(cleanName('Finely Chopped Fresh Parsley (optional)')).toBe('parsley');
    expect(cleanName('butter, softened')).toBe('butter');
  });
});

describe('estimateGrams', () => {
  it('weighs measured, weighed and counted lines', () => {
    expect(estimateGrams({ amount: 1, unit: 'lb', name: 'chicken' })).toBeCloseTo(453.6);
    expect(estimateGrams({ amount: 1, unit: 'cup', name: 'milk' })).toBeCloseTo(240);
    expect(estimateGrams({ amount: 1, unit: 'cup', name: 'flour' })).toBeCloseTo(127.2);
    expect(estimateGrams({ amount: 2, unit: '', name: 'eggs' })).toBe(100);
    expect(estimateGrams({ amount: 3, unit: 'clove', name: 'garlic' })).toBe(9);
  });

  it('gives up when the amount or the item is unknown', () => {
    expect(estimateGrams({ amount: 0, unit: '', name: 'salt' })).toBeNull();
    expect(estimateGrams({ amount: 1, unit: 'bunch', name: 'cilantro' })).toBeNull();
    expect(estimateGrams({ amount: 2, unit: '', name: 'mystery thing' })).toBeNull();
  });

  it('hints an aisle so searched products land in a sensible section', () => {
    expect(aisleHint('bell pepper')).toBe('produce');
    expect(aisleHint('black pepper')).toBe('spices');
    expect(aisleHint('chicken thighs')).toBe('meat');
    expect(aisleHint('cheddar cheese')).toBe('dairy');
    expect(aisleHint('quark')).toBeNull();
  });

  it('gives the matcher a metric weight', () => {
    const m = toMatchable(parseIngredientLine('2 chicken breasts'));
    expect(m.metric).toEqual({ amount: 400, unit: 'g' });
    expect(m.aisle).toBe('meat');
  });
});

// ---------------------------------------------------------------------------------

const page = (jsonLd: unknown, head = '') => `<!doctype html><html><head>${head}
<script type="application/ld+json">${typeof jsonLd === 'string' ? jsonLd : JSON.stringify(jsonLd)}</script>
</head><body><p>Long story about the recipe.</p></body></html>`;

describe('extractRecipe', () => {
  const recipe = {
    '@context': 'https://schema.org',
    '@type': 'Recipe',
    name: 'Black Bean &amp; Corn Tacos',
    recipeYield: ['4', '4 servings'],
    totalTime: 'PT35M',
    recipeIngredient: ['1 (15 oz) can black beans', '1 cup corn', '<b>8</b> tortillas'],
    recipeInstructions: [{ '@type': 'HowToStep', text: 'Secret step text from the site.' }],
    image: 'https://example.com/photo.jpg',
    description: 'A lovely description.',
  };

  it('reads the facts and nothing else', () => {
    const r = extractRecipe(page(recipe), 'https://www.example.com/tacos#reviews');
    expect(r).toEqual({
      name: 'Black Bean & Corn Tacos',
      servings: 4,
      ingredients: ['1 (15 oz) can black beans', '1 cup corn', '8 tortillas'],
      totalMinutes: 35,
      sourceUrl: 'https://www.example.com/tacos#reviews',
      siteName: 'example.com',
    });
    // Steps, photos and descriptions are the site's own work and never come through.
    const all = JSON.stringify(r);
    expect(all).not.toMatch(/Secret step|photo\.jpg|lovely description/);
  });

  it('finds the recipe inside an @graph, with an array @type', () => {
    const graph = {
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebPage', name: 'Page' },
        { ...recipe, '@type': ['Recipe', 'NewsArticle'], publisher: { name: 'Taco Blog' } },
      ],
    };
    const r = extractRecipe(page(graph), 'https://tacos.example/r');
    expect(r.name).toBe('Black Bean & Corn Tacos');
    expect(r.siteName).toBe('Taco Blog');
  });

  it('prefers og:site_name, and skips broken JSON-LD blocks', () => {
    const html =
      page('{ not json') + page(recipe, '<meta property="og:site_name" content="Example Kitchen">');
    expect(extractRecipe(html, 'https://example.com/x').siteName).toBe('Example Kitchen');
  });

  it('adds prep and cook time when there is no total', () => {
    const { totalTime: _t, ...rest } = recipe;
    const r = extractRecipe(
      page({ ...rest, prepTime: 'PT10M', cookTime: 'PT1H' }),
      'https://e.com',
    );
    expect(r.totalMinutes).toBe(70);
  });

  it('refuses pages with no recipe data, or none usable', () => {
    expect(() => extractRecipe('<html>nothing</html>', 'https://e.com')).toThrow(RecipeImportError);
    expect(() =>
      extractRecipe(
        page({ '@type': 'Recipe', name: 'Empty', recipeIngredient: [] }),
        'https://e.com',
      ),
    ).toThrow(/no title or ingredients/);
  });

  it('caps the ingredient list', () => {
    const many = { ...recipe, recipeIngredient: Array.from({ length: 80 }, (_, i) => `${i} eggs`) };
    expect(extractRecipe(page(many), 'https://e.com').ingredients).toHaveLength(60);
  });

  it('parses yields, durations and entities', () => {
    expect(parseYield('Serves 6-8')).toBe(6);
    expect(parseYield(3)).toBe(3);
    expect(parseYield('a crowd')).toBeNull();
    expect(parseYield(500)).toBe(40);
    expect(parseDuration('PT1H15M')).toBe(75);
    expect(parseDuration('P0DT0H45M')).toBe(45);
    expect(parseDuration('PT')).toBeNull();
    expect(parseDuration('45 minutes')).toBeNull();
    expect(plainText('Mac &#38; cheese &#x2014; &frac12; cup &bogus;')).toBe(
      'Mac & cheese — ½ cup &bogus;',
    );
  });
});

// ---------------------------------------------------------------------------------

describe('safe fetching of a pasted link', () => {
  it.each([
    ['127.0.0.1', true],
    ['10.1.2.3', true],
    ['172.20.0.1', true],
    ['192.168.1.10', true],
    ['169.254.169.254', true],
    ['100.64.0.1', true],
    ['0.0.0.0', true],
    ['224.0.0.1', true],
    ['::1', true],
    ['fd00::1', true],
    ['fe80::1', true],
    ['::ffff:127.0.0.1', true],
    ['not-an-ip', true],
    ['93.184.216.34', false],
    ['172.32.0.1', false],
    ['192.0.0.8', true],
    ['192.0.2.1', true],
    ['198.51.100.7', true],
    ['203.0.113.9', true],
    // WordPress.com and VIP, home to many recipe blogs, are public.
    ['192.0.78.9', false],
    ['192.0.66.2', false],
    ['2606:4700::1111', false],
    ['::7f00:1', true],
    ['0:0:0:0:0:0:0:1', true],
    ['::ffff:7f00:1', true],
    ['fec0::1', true],
    ['2002:a00:1::', true],
    ['64:ff9b:1::1', true],
    ['100::1', true],
  ])('%s private: %s', (address, expected) => {
    expect(isPrivateAddress(address)).toBe(expected);
  });

  it('accepts ordinary web links and drops the fragment', () => {
    expect(validatePublicUrl(' https://example.com/r?id=1#top ').toString()).toBe(
      'https://example.com/r?id=1',
    );
  });

  it.each([
    'not a url',
    'ftp://example.com/r',
    'file:///etc/passwd',
    'https://user:pw@example.com/',
    'https://example.com:8443/',
    'http://localhost/',
    'http://127.0.0.1/',
    'http://[::1]/',
    'http://169.254.169.254/latest/meta-data',
    'http://db.internal/',
  ])('rejects %s', (url) => {
    expect(() => validatePublicUrl(url)).toThrow(RecipeImportError);
  });

  it('refuses hostnames that resolve to a private address', (done) => {
    const lookup = publicOnlyLookup(((_h: string, _o: unknown, cb: (...a: unknown[]) => void) =>
      cb(null, [
        { address: '93.184.216.34', family: 4 },
        { address: '10.0.0.5', family: 4 },
      ])) as never);
    (lookup as unknown as (h: string, o: object, cb: (e: Error | null) => void) => void)(
      'sneaky.example',
      {},
      (err) => {
        expect(err).toBeInstanceOf(RecipeImportError);
        done();
      },
    );
  });

  it('hands back public addresses in the form asked for', (done) => {
    const lookup = publicOnlyLookup(((_h: string, _o: unknown, cb: (...a: unknown[]) => void) =>
      cb(null, [{ address: '93.184.216.34', family: 4 }])) as never) as unknown as (
      h: string,
      o: object,
      cb: (e: Error | null, a?: unknown, f?: number) => void,
    ) => void;
    lookup('example.com', {}, (err, address, family) => {
      expect(err).toBeNull();
      expect(address).toBe('93.184.216.34');
      expect(family).toBe(4);
      lookup('example.com', { all: true }, (_e, list) => {
        expect(list).toEqual([{ address: '93.184.216.34', family: 4 }]);
        done();
      });
    });
  });

  const scripted = (responses: Record<string, RawResponse>) =>
    jest.fn(async (url: URL) => {
      const r = responses[url.toString()];
      if (!r) throw new Error(`unexpected ${url}`);
      return r;
    });
  const html = (body = '<html></html>'): RawResponse => ({ status: 200, type: 'text/html', body });
  const redirect = (location: string): RawResponse => ({
    status: 301,
    location,
    type: '',
    body: '',
  });

  it('follows redirects and reports where the page came from', async () => {
    const get = scripted({
      'http://example.com/r': redirect('https://www.example.com/r'),
      'https://www.example.com/r': redirect('/recipes/r'),
      'https://www.example.com/recipes/r': html('<p>ok</p>'),
    });
    expect(await createSafeFetch({ get })('http://example.com/r')).toEqual({
      html: '<p>ok</p>',
      finalUrl: 'https://www.example.com/recipes/r',
    });
  });

  it.each([
    ['a private address', 'http://169.254.169.254/latest/meta-data', /private address/],
    ['a non-standard port', 'https://example.com:8443/admin', /standard web ports/],
    ['another scheme', 'file:///etc/passwd', /http and https/],
  ])('refuses a redirect to %s', async (_what, location, message) => {
    const get = scripted({ 'https://example.com/r': redirect(location) });
    await expect(createSafeFetch({ get })('https://example.com/r')).rejects.toThrow(message);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it('gives up on redirect loops, refusals and non-pages', async () => {
    const loop = scripted({ 'https://example.com/a': redirect('/a') });
    await expect(
      createSafeFetch({ get: loop, maxRedirects: 2 })('https://example.com/a'),
    ).rejects.toThrow(/too many times/);
    expect(loop).toHaveBeenCalledTimes(3);
    const blocked = scripted({
      'https://example.com/a': { status: 403, type: 'text/html', body: '' },
    });
    await expect(createSafeFetch({ get: blocked })('https://example.com/a')).rejects.toThrow(
      /didn’t let us read/,
    );
    const pdf = scripted({
      'https://example.com/a': { status: 200, type: 'application/pdf', body: '' },
    });
    await expect(createSafeFetch({ get: pdf })('https://example.com/a')).rejects.toThrow(
      /isn’t a web page/,
    );
  });

  it('never connects when DNS points at the server itself', async () => {
    const fetchPage = createSafeFetch({
      lookup: ((_h: string, _o: unknown, cb: (...a: unknown[]) => void) =>
        cb(null, [{ address: '127.0.0.1', family: 4 }])) as never,
    });
    await expect(fetchPage('http://rebind.example/recipe')).rejects.toThrow(/private address/);
  });
});

// ---------------------------------------------------------------------------------

describe('estimateNutrition', () => {
  const foods: FoodLookup = {
    per100g: async (name) =>
      ({
        milk: { calories: 60, proteinG: 3.2, carbsG: 4.8, fatG: 3.3 },
        eggs: { calories: 143, proteinG: 12.6, carbsG: 0.7, fatG: 9.5 },
      })[name] ?? null,
  };

  it('adds up ingredients by weight and divides by servings', async () => {
    const lines = ['2 cups milk', '4 eggs', 'salt to taste', '1 bunch mystery herb', '2 kumquat'];
    const est = await estimateNutrition(lines.map(parseIngredientLine), 2, foods);
    // milk 480 g = 288 kcal, eggs 200 g = 286 kcal; per serving (288 + 286) / 2 = 287
    expect(est.perServing.calories).toBe(287);
    expect(est.perServing.proteinG).toBeCloseTo((15.36 + 25.2) / 2, 1);
    // Salt adds nothing, so it isn't reported; the rest couldn't be counted.
    expect(est.notCounted).toEqual(['1 bunch mystery herb', '2 kumquat']);
  });

  it('treats zero servings as one', async () => {
    const est = await estimateNutrition([parseIngredientLine('100 g milk')], 0, foods);
    expect(est.perServing.calories).toBe(60);
  });
});

describe('UsdaFoodLookup', () => {
  const fdc = (foods: unknown[]) =>
    jest.fn(async () => new Response(JSON.stringify({ foods }), { status: 200 }));

  it('reads kcal, protein, carbs and fat per 100 g, and caches by name', async () => {
    const fetchFn = fdc([
      { description: 'no energy', foodNutrients: [{ nutrientId: 1003, value: 1 }] },
      {
        description: 'Milk, whole',
        foodNutrients: [
          { nutrientId: 1062, value: 255, unitName: 'kJ' },
          { nutrientId: 1008, value: 61, unitName: 'KCAL' },
          { nutrientId: 1003, value: 3.2 },
          { nutrientId: 1004, value: 3.3 },
          { nutrientId: 1005, value: 4.8 },
        ],
      },
    ]);
    const usda = new UsdaFoodLookup('KEY', fetchFn as never, 'https://fdc.test');
    expect(await usda.per100g(' Milk ')).toEqual({
      calories: 61,
      proteinG: 3.2,
      carbsG: 4.8,
      fatG: 3.3,
    });
    await usda.per100g('milk');
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://fdc.test/foods/search?api_key=KEY');
    expect(JSON.parse(String(init.body))).toMatchObject({
      query: 'milk',
      dataType: ['Foundation', 'SR Legacy'],
    });
  });

  it('falls back to Atwater energy, and returns null when nothing fits', async () => {
    const atwater = new UsdaFoodLookup(
      'K',
      fdc([{ foodNutrients: [{ nutrientId: 2047, value: 40 }] }]) as never,
    );
    expect((await atwater.per100g('onion'))?.calories).toBe(40);
    const none = new UsdaFoodLookup('K', fdc([]) as never);
    expect(await none.per100g('unobtainium')).toBeNull();
  });

  it('reports an unavailable lookup', async () => {
    const limited = new UsdaFoodLookup(
      'K',
      jest.fn(async () => new Response('', { status: 429 })) as never,
    );
    await expect(limited.per100g('milk')).rejects.toThrow(NutritionUnavailableError);
    const down = new UsdaFoodLookup(
      'K',
      jest.fn(async () => {
        throw new Error('offline');
      }) as never,
    );
    await expect(down.per100g('milk')).rejects.toThrow(NutritionUnavailableError);
  });
});

// ---------------------------------------------------------------------------------

describe('buildIngredients', () => {
  const priced = [
    product('milk-gal', 'milk', 3785, 'ml', { section: 'dairy-eggs' }),
    product('eggs-12', 'eggs', 12, 'each'),
    product('onion-yellow-3lb', 'yellow onion', 1361, 'g'),
  ];
  const tortillas = product('kroger:0001', 'flour tortillas', 10, 'each', {
    krogerProductId: '0001',
  });
  const finder = {
    find: jest.fn(async (ing: { name: string }) =>
      ing.name.includes('tortilla') ? { product: tortillas, priceCents: 299 } : null,
    ),
  };

  it('reports a line it cannot name instead of skipping it', async () => {
    const search = { find: jest.fn(finder.find) };
    const built = await buildIngredients(['2 (optional)', '1 cup water'], {
      priced,
      finder: search,
      locationId: 'L1',
    });
    expect(built.unpriced).toEqual(['2 (optional)']);
    expect(built.matches.map((m) => m.skipped)).toEqual([false, true]);
    expect(built.matches[0]).toMatchObject({ product: null, quantity: null });
    expect(search.find).not.toHaveBeenCalled();
  });

  it('matches our products first, then searches Kroger, and reports the rest', async () => {
    const built = await buildIngredients(
      [
        '1 cup milk',
        '3 eggs',
        '8 tortillas',
        '1 tsp dragon fruit powder',
        '2 cups water',
        '',
        '1 yellow onion, diced',
        '1/2 yellow onion, for garnish',
      ],
      { priced, finder, locationId: 'L1' },
    );
    expect(built.ingredients).toEqual([
      { productId: 'milk-gal', quantity: 240, display: '1 cup milk' },
      { productId: 'eggs-12', quantity: 3, display: '3 eggs' },
      { productId: 'kroger:0001', quantity: 8, display: '8 tortillas' },
      {
        productId: 'onion-yellow-3lb',
        quantity: 165,
        display: '1 yellow onion, diced; 1/2 yellow onion, for garnish',
      },
    ]);
    expect(built.newProducts).toEqual([tortillas]);
    expect(built.unpriced).toEqual(['1 tsp dragon fruit powder']);
    expect(built.matches.find((m) => m.line === '2 cups water')?.skipped).toBe(true);
    expect(finder.find).toHaveBeenCalledWith(expect.objectContaining({ name: 'tortillas' }), 'L1');
  });
});

describe('quantityFor', () => {
  const q = (line: string, p: Product) => quantityFor(parseIngredientLine(line), p);
  const beans = product('beans', 'black beans', 425, 'g');
  const cilantro = product('cilantro', 'cilantro', 1, 'each');
  const onions = product('onion', 'yellow onion', 8, 'each');

  it('buys one package per can, jar or bunch', () => {
    expect(q('2 cans black beans', beans)).toBe(850);
    expect(q('1 bunch cilantro', cilantro)).toBe(1);
    expect(q('2 jars salsa', product('salsa', 'salsa', 1, 'each'))).toBe(2);
  });

  it('turns a measured amount of something sold by count into whole items', () => {
    // No weight known for a bunch of cilantro: one bunch covers a few spoonfuls.
    expect(q('3 tablespoons chopped cilantro', cilantro)).toBe(1);
    // 2 cups of onion is about 480 g; at about 110 g an onion that's 5.
    expect(q('2 cups diced onion', onions)).toBe(5);
  });

  it('otherwise converts as before', () => {
    expect(q('2 onions', onions)).toBe(2);
    expect(q('1 (15 oz) can black beans', beans)).toBeCloseTo(425.25);
    expect(q('8 oz black beans', beans)).toBeCloseTo(226.8);
  });
});

describe('slugify', () => {
  it('makes short, safe ids', () => {
    expect(slugify('Sheet-Pan Chicken & Veggies!')).toBe('sheet-pan-chicken-veggies');
    expect(slugify('Crème brûlée')).toBe('creme-brulee');
    expect(slugify('!!!')).toBe('recipe');
    expect(slugify('a'.repeat(60))).toHaveLength(40);
  });
});
