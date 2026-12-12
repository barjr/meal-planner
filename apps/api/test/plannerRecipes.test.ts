import { PlannerError, type Product } from '@meal-planner/core';
import {
  addDiscoverRecipes,
  externalRecipeId,
  guessAllergens,
  KrogerProductFinder,
  matchProduct,
  parseExternalId,
  quantityIn,
  sectionForAisle,
} from '../src/discover/plannerRecipes';
import {
  SPOONACULAR_CACHE_MS,
  SpoonacularClient,
  type DiscoverIngredient,
  type DiscoverSource,
  type PlanningRecipe,
} from '../src/discover/spoonacular';
import type { KrogerCatalogItem } from '../src/kroger';
import type { StoreCatalog } from '../src/plans/storePlanner';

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

const catalogProducts = [
  product('onion-yellow', 'Yellow onions', 8, 'each'),
  product('garlic', 'Garlic', 30, 'each'),
  product('garlic-powder', 'Garlic powder', 85, 'g', { isStaple: true }),
  product('olive-oil', 'Extra virgin olive oil', 500, 'ml', { isStaple: true }),
  product('penne', 'Penne rigate', 454, 'g', { contains: ['gluten'] }),
  product('butter', 'Salted butter', 454, 'g', { contains: ['dairy'] }),
  product('peanut-butter', 'Creamy peanut butter', 454, 'g', { contains: ['nuts'] }),
  product('chicken-breast', 'Boneless skinless chicken breasts', 680, 'g', {
    contains: ['meat'],
  }),
];

const ing = (
  name: string,
  amount: number,
  unit: string,
  extra: Partial<DiscoverIngredient> = {},
) => ({
  name,
  original: `${amount} ${unit} ${name}`,
  amount,
  unit,
  metric: null,
  aisle: null,
  ...extra,
});

describe('Discover recipe ids', () => {
  it('round-trips the meal and Spoonacular id', () => {
    const id = externalRecipeId('dinner', 715538);
    expect(id).toBe('spoonacular:dinner:715538');
    expect(parseExternalId(id)).toEqual({ meal: 'dinner', spoonacularId: 715538 });
    expect(parseExternalId('turkey-chili')).toBeNull();
    expect(parseExternalId('spoonacular:brunch:1')).toBeNull();
  });
});

describe('matchProduct', () => {
  it.each([
    ['onions', 'onion-yellow'],
    ['garlic', 'garlic'],
    ['garlic powder', 'garlic-powder'],
    ['olive oil', 'olive-oil'],
    ['butter', 'butter'],
    ['peanut butter', 'peanut-butter'],
    ['chicken breast', 'chicken-breast'],
  ])('matches %s to %s', (name, id) => {
    expect(matchProduct(name, catalogProducts)?.id).toBe(id);
  });

  it.each(['red onion', 'saffron', 'chicken thighs', ''])('leaves %s unmatched', (name) => {
    expect(matchProduct(name, catalogProducts)).toBeNull();
  });
});

describe('quantityIn', () => {
  const grams = { unit: 'g' as const, packageSize: 454 };
  const ml = { unit: 'ml' as const, packageSize: 500 };
  const each = { unit: 'each' as const, packageSize: 8 };

  it('prefers the metric amount', () => {
    expect(quantityIn(ing('penne', 1, 'lb', { metric: { amount: 453.6, unit: 'g' } }), grams)).toBe(
      453.6,
    );
  });

  it('converts US measures', () => {
    expect(quantityIn(ing('penne', 8, 'oz'), grams)).toBeCloseTo(226.8);
    expect(quantityIn(ing('olive oil', 2, 'Tbsps'), ml)).toBeCloseTo(29.58);
    expect(quantityIn(ing('olive oil', 0.5, 'cups'), ml)).toBe(120);
    // Grams and millilitres are close enough to swap.
    expect(quantityIn(ing('butter', 3, 'tablespoons'), grams)).toBeCloseTo(44.37);
  });

  it('counts whole items', () => {
    expect(quantityIn(ing('onion', 2, 'medium'), each)).toBe(2);
    expect(quantityIn(ing('garlic', 3, 'cloves'), each)).toBe(3);
    expect(quantityIn(ing('onion', 1.5, ''), each)).toBe(1.5);
  });

  it('assumes one package when the amount can not be converted', () => {
    expect(quantityIn(ing('penne', 1, 'box'), grams)).toBe(454);
    expect(quantityIn(ing('onion', 200, 'g'), each)).toBe(200);
    expect(quantityIn(ing('onion', 0, 'pinch'), each)).toBe(1);
  });
});

describe('guessAllergens and sectionForAisle', () => {
  it('reads allergens from the words', () => {
    expect(guessAllergens('bacon')).toEqual(['meat', 'pork']);
    expect(guessAllergens('heavy cream')).toEqual(['dairy']);
    expect(guessAllergens('almond milk')).toEqual(['nuts']);
    expect(guessAllergens('eggplant')).toEqual([]);
    expect(guessAllergens('nutmeg')).toEqual([]);
    expect(guessAllergens('butternut squash')).toEqual([]);
    expect(guessAllergens('soy sauce')).toEqual(['gluten']);
  });

  it('maps Spoonacular aisles to store sections', () => {
    expect(sectionForAisle('Produce')).toBe('produce');
    expect(sectionForAisle('Milk, Eggs, Other Dairy')).toBe('dairy-eggs');
    expect(sectionForAisle('Spices and Seasonings')).toBe('spices-oils');
    expect(sectionForAisle('Pasta and Rice')).toBe('grains-pasta');
    expect(sectionForAisle(null)).toBe('pantry');
  });
});

function fakeKroger(items: Record<string, KrogerCatalogItem[]>) {
  const searchProducts = jest.fn(async (term: string) => items[term] ?? []);
  return { searchProducts };
}

const saffron: KrogerCatalogItem = {
  krogerProductId: '0001111',
  description: 'Saffron Threads',
  brand: 'McCormick',
  size: '0.06 oz',
  priceCents: 1299,
  pricePerUnit: null,
};

describe('KrogerProductFinder', () => {
  it('picks the cheapest priced product and caches it for an hour', async () => {
    let now = 0;
    const kroger = fakeKroger({
      'red onion': [
        {
          ...saffron,
          krogerProductId: 'big',
          description: 'Red Onions',
          size: '3 lb',
          priceCents: 399,
          pricePerUnit: { cents: 8.3, per: 'oz' },
        },
        {
          ...saffron,
          krogerProductId: 'one',
          description: 'Red Onion',
          size: '1 lb',
          priceCents: 199,
          pricePerUnit: { cents: 12.4, per: 'oz' },
        },
        {
          ...saffron,
          krogerProductId: 'nop',
          description: 'No price',
          size: '1 lb',
          priceCents: null,
          pricePerUnit: null,
        },
      ],
    });
    const finder = new KrogerProductFinder(kroger, () => now);
    const found = await finder.find(ing('red onion', 1, ''), 'L1');
    expect(found?.product).toMatchObject({
      id: 'kroger:big',
      krogerProductId: 'big',
      unit: 'g',
      contains: [],
    });
    expect(found?.product.packageSize).toBeCloseTo(1360.8, 0);
    expect(found?.priceCents).toBe(399);
    await finder.find(ing('red onion', 1, ''), 'L1');
    expect(kroger.searchProducts).toHaveBeenCalledTimes(1);
    now = 60 * 60 * 1000;
    await finder.find(ing('red onion', 1, ''), 'L1');
    expect(kroger.searchProducts).toHaveBeenCalledTimes(2);
  });

  it('returns null when nothing has a price and a size', async () => {
    const finder = new KrogerProductFinder(fakeKroger({ x: [{ ...saffron, size: 'bunch' }] }));
    expect(await finder.find(ing('x', 1, ''), 'L1')).toBeNull();
  });
});

const pasta: PlanningRecipe = {
  id: 715538,
  title: 'Bruschetta pasta',
  servings: 4,
  nutrition: { calories: 512, proteinG: 15, carbsG: 80, fatG: 12 },
  readyInMinutes: 35,
  ingredients: [
    ing('penne', 1, 'lb', { metric: { amount: 453.6, unit: 'g' } }),
    ing('olive oil', 2, 'Tbsps'),
    ing('water', 4, 'cups'),
    ing('saffron', 1, 'pinch', { aisle: 'Spices and Seasonings' }),
    ing('truffle', 1, 'whole'),
  ],
};

function discoverWith(recipes: Record<number, PlanningRecipe>): DiscoverSource {
  return {
    search: jest.fn(),
    get: jest.fn(),
    getForPlanning: jest.fn(async (id: number) => recipes[id] ?? null),
  };
}

const baseCatalog = (): StoreCatalog => ({
  recipes: [],
  products: new Map(catalogProducts.map((p) => [p.id, p])),
  prices: new Map([
    ['penne', 179],
    ['olive-oil', 799],
  ]),
  priceResults: [],
  substituteFor: new Map(),
  pricesAsOf: null,
  stale: false,
});

describe('addDiscoverRecipes', () => {
  it('adds each Discover recipe with matched, priced ingredients', async () => {
    const discover = discoverWith({ 715538: pasta });
    const finder = new KrogerProductFinder(fakeKroger({ saffron: [saffron] }));
    const id = externalRecipeId('dinner', 715538);
    const { catalog, notPriced } = await addDiscoverRecipes(baseCatalog(), [id, 'x', null, id], {
      discover,
      finder,
      locationId: 'L1',
    });
    expect(discover.getForPlanning).toHaveBeenCalledTimes(1);
    const recipe = catalog.recipes.find((r) => r.id === id)!;
    expect(recipe).toMatchObject({ name: 'Bruschetta pasta', mealType: 'dinner', servings: 4 });
    expect(recipe.nutrition.calories).toBe(512);
    expect(recipe.ingredients.map((i) => i.productId)).toEqual([
      'penne',
      'olive-oil',
      'kroger:0001111',
    ]);
    expect(catalog.prices.get('kroger:0001111')).toBe(1299);
    expect(catalog.products.get('kroger:0001111')).toMatchObject({
      section: 'spices-oils',
      isStaple: true,
    });
    // Water is skipped; the truffle isn't sold anywhere.
    expect(notPriced).toEqual([
      { recipeId: id, name: 'Bruschetta pasta', ingredients: ['truffle'] },
    ]);
  });

  it('leaves the catalog alone when the week has no Discover recipes', async () => {
    const catalog = baseCatalog();
    const res = await addDiscoverRecipes(catalog, ['penne-bake'], {
      finder: new KrogerProductFinder(fakeKroger({})),
      locationId: 'L1',
    });
    expect(res.catalog).toBe(catalog);
  });

  it('explains when a Discover recipe is gone', async () => {
    await expect(
      addDiscoverRecipes(baseCatalog(), [externalRecipeId('lunch', 9)], {
        discover: discoverWith({}),
        finder: new KrogerProductFinder(fakeKroger({})),
        locationId: 'L1',
      }),
    ).rejects.toThrow(PlannerError);
  });
});

describe('SpoonacularClient cache', () => {
  it('reuses recipe details for up to an hour', async () => {
    let now = 0;
    const fetchFn = jest.fn(
      async () =>
        new Response(
          JSON.stringify({
            id: 1,
            title: 'Soup',
            servings: 2,
            extendedIngredients: [
              {
                original: '2 cups chicken broth',
                nameClean: 'Chicken Broth',
                amount: 2,
                unit: 'cups',
                aisle: 'Canned and Jarred',
                measures: { metric: { amount: 473.176, unitShort: 'ml' } },
              },
              { original: 'salt', name: '', amount: 1 },
            ],
            nutrition: {
              nutrients: [
                { name: 'Calories', amount: 120.4 },
                { name: 'Protein', amount: 6.2 },
              ],
            },
          }),
          { status: 200 },
        ),
    ) as unknown as typeof fetch;
    const client = new SpoonacularClient('k', { fetchFn, now: () => now });
    const planning = await client.getForPlanning(1);
    expect(planning).toEqual({
      id: 1,
      title: 'Soup',
      servings: 2,
      nutrition: { calories: 120, proteinG: 6, carbsG: 0, fatG: 0 },
      readyInMinutes: null,
      ingredients: [
        {
          name: 'chicken broth',
          original: '2 cups chicken broth',
          amount: 2,
          unit: 'cups',
          metric: { amount: 473.176, unit: 'ml' },
          aisle: 'Canned and Jarred',
        },
      ],
    });
    await client.get(1);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    now = SPOONACULAR_CACHE_MS;
    await client.get(1);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
});
