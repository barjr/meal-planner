/**
 * User recipes end to end: import from a link, preview, save, plan with, delete.
 * Real Postgres and the mock Kroger client; the web page and USDA are faked.
 * Needs TEST_DATABASE_URL; the database is wiped and re-seeded.
 */
import type { Pool } from 'pg';
import request from 'supertest';
import { seed } from '../seed/seed';
import { createApp } from '../src/app';
import { migrate } from '../src/db/migrate';
import { createPool } from '../src/db/pool';
import { MockKrogerClient } from '../src/kroger/mockClient';
import { PgPriceCache } from '../src/prices/priceCache';
import { PriceService } from '../src/prices/priceService';
import { ProductRepo } from '../src/products/productRepo';
import { DbRecipeSource } from '../src/recipes/dbRecipeSource';
import { seedProducts } from '../src/seed-data';
import type { FoodLookup } from '../src/userRecipes/nutrition';
import { PgUserRecipeStore } from '../src/userRecipes/pgUserRecipeStore';
import { RecipeImportError } from '../src/userRecipes/recipeImport';
import type { FetchPage } from '../src/userRecipes/safeFetch';

const url = process.env.TEST_DATABASE_URL;
const describeDb = url ? describe : describe.skip;

const PAGE = `<html><head>
<meta property="og:site_name" content="Example Kitchen">
<script type="application/ld+json">${JSON.stringify({
  '@context': 'https://schema.org',
  '@type': 'Recipe',
  name: 'Garlicky Spinach Eggs',
  recipeYield: '2 servings',
  totalTime: 'PT15M',
  recipeIngredient: [
    '4 large eggs',
    '2 cups baby spinach',
    '2 cloves garlic',
    '1 tsp unicorn dust',
  ],
  recipeInstructions: [{ '@type': 'HowToStep', text: 'The site’s own step text.' }],
})}</script></head><body></body></html>`;

describeDb('User recipes API (integration)', () => {
  let pool: Pool;
  let app: ReturnType<typeof createApp>;
  const fetched: string[] = [];
  const fetchPage: FetchPage = async (u) => {
    fetched.push(u);
    if (u.includes('broken')) throw new RecipeImportError('That page couldn’t be loaded.');
    return { html: PAGE, finalUrl: 'https://kitchen.example/eggs' };
  };
  const foods: FoodLookup = {
    per100g: async (name) =>
      ({
        eggs: { calories: 143, proteinG: 12.6, carbsG: 0.7, fatG: 9.5 },
        'baby spinach': { calories: 23, proteinG: 2.9, carbsG: 3.6, fatG: 0.4 },
        garlic: { calories: 149, proteinG: 6.4, carbsG: 33, fatG: 0.5 },
      })[name] ?? null,
  };

  beforeAll(async () => {
    pool = createPool(url!);
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await migrate(pool);
    const client = await pool.connect();
    try {
      await seed(client);
    } finally {
      client.release();
    }
    const products = new ProductRepo(pool);
    const kroger = new MockKrogerClient(seedProducts);
    app = createApp({
      kroger,
      recipes: new DbRecipeSource(pool),
      prices: new PriceService({
        kroger,
        cache: new PgPriceCache(pool),
        products,
        ttlHours: 24,
        quoteKey: (p) => p.krogerProductId ?? p.id,
      }),
      products,
      krogerMode: 'mock',
      userRecipes: { store: new PgUserRecipeStore(pool), foods, fetchPage },
    });
  });

  afterAll(async () => {
    await pool?.end();
  });

  it('imports only the facts from one pasted link', async () => {
    const res = await request(app)
      .post('/recipes/import')
      .send({ url: 'https://kitchen.example/eggs' })
      .expect(200);
    expect(res.body.draft).toEqual({
      name: 'Garlicky Spinach Eggs',
      servings: 2,
      ingredients: ['4 large eggs', '2 cups baby spinach', '2 cloves garlic', '1 tsp unicorn dust'],
      totalMinutes: 15,
      sourceUrl: 'https://kitchen.example/eggs',
      siteName: 'Example Kitchen',
    });
    expect(JSON.stringify(res.body)).not.toContain('step text');
    expect(fetched).toEqual(['https://kitchen.example/eggs']);
  });

  it('explains an import that fails', async () => {
    const res = await request(app)
      .post('/recipes/import')
      .send({ url: 'https://kitchen.example/broken' })
      .expect(422);
    expect(res.body.error).toMatch(/couldn’t be loaded/);
  });

  it('previews product matches and estimated nutrition', async () => {
    const res = await request(app)
      .post('/recipes/preview')
      .send({
        locationId: 'MOCK-001',
        servings: 2,
        ingredients: [
          '4 large eggs',
          '2 cups baby spinach',
          '2 cloves garlic',
          '1 tsp unicorn dust',
        ],
      })
      .expect(200);
    const byLine = Object.fromEntries(
      res.body.ingredients.map((i: { line: string; product: { id: string } | null }) => [
        i.line,
        i.product?.id ?? null,
      ]),
    );
    expect(byLine['2 cups baby spinach']).toBe('spinach-baby');
    expect(byLine['2 cloves garlic']).toBe('garlic');
    expect(byLine['1 tsp unicorn dust']).toBeNull();
    expect(res.body.unpriced).toEqual(['1 tsp unicorn dust']);
    // eggs 200 g = 286, spinach 2 cups ~ 57.6 g = 13, garlic 6 g = 9 -> 308 / 2
    expect(res.body.nutrition.calories).toBe(154);
    expect(res.body.notCounted).toEqual(['1 tsp unicorn dust']);
  });

  let importedId: string;

  it('saves an imported recipe without its steps, and plans with it', async () => {
    const res = await request(app)
      .post('/recipes')
      .send({
        locationId: 'MOCK-001',
        name: 'Garlicky Spinach Eggs',
        mealType: 'breakfast',
        servings: 2,
        prepMinutes: 15,
        steps: ['Should not be kept for an imported recipe'],
        ingredients: [
          '4 large eggs',
          '2 cups baby spinach',
          '2 cloves garlic',
          '1 tsp unicorn dust',
        ],
        link: { url: 'https://kitchen.example/eggs', siteName: 'Example Kitchen' },
      })
      .expect(201);
    const recipe = res.body.recipe;
    importedId = recipe.id;
    expect(recipe.id).toMatch(/^user-garlicky-spinach-eggs-[0-9a-f]{6}$/);
    expect(recipe).toMatchObject({
      origin: 'user',
      steps: [],
      link: { url: 'https://kitchen.example/eggs', siteName: 'Example Kitchen' },
      nutritionEstimated: true,
      nutrition: { calories: 154 },
      unpricedIngredients: ['1 tsp unicorn dust'],
    });
    expect(recipe.ingredients.map((i: { productId: string }) => i.productId)).toEqual(
      expect.arrayContaining(['spinach-baby', 'garlic']),
    );

    const mine = await request(app).get('/recipes?origin=user').expect(200);
    expect(mine.body.recipes.map((r: { id: string }) => r.id)).toEqual([importedId]);

    const cost = await request(app)
      .get(`/recipes/${importedId}/cost?locationId=MOCK-001`)
      .expect(200);
    expect(cost.body.totalCents).toBeGreaterThan(0);

    // It is an ordinary recipe to the planner: a swap can pick it.
    const plan = await request(app)
      .post('/plans')
      .send({
        locationId: 'MOCK-001',
        budgetCents: 15000,
        members: [{ name: 'A', dailyCalories: 2000 }],
        seed: 1,
      })
      .expect(200);
    const swaps = await request(app)
      .post('/plans/swap-options')
      .send({
        locationId: 'MOCK-001',
        budgetCents: 15000,
        members: [{ name: 'A', dailyCalories: 2000 }],
        selection: plan.body.selection,
        slot: { day: 0, meal: 'breakfast' },
      })
      .expect(200);
    expect(swaps.body.options.map((o: { recipeId: string }) => o.recipeId)).toContain(importedId);
  });

  it('saves a hand-written recipe with its steps and the calories given', async () => {
    const res = await request(app)
      .post('/recipes')
      .send({
        locationId: 'MOCK-001',
        name: 'My Spinach Salad',
        mealType: 'lunch',
        servings: 1,
        steps: ['Toss everything together.'],
        ingredients: ['2 cups baby spinach', '1 lemon'],
        nutrition: { calories: 120, proteinG: 3 },
      })
      .expect(201);
    expect(res.body.recipe).toMatchObject({
      steps: ['Toss everything together.'],
      link: null,
      nutritionEstimated: false,
      // Calories and protein as given; the rest filled from the estimate.
      nutrition: { calories: 120, proteinG: 3, carbsG: 2.1, fatG: 0.2 },
    });
  });

  it('reuses a product already saved for the same Kroger item, in its own unit', async () => {
    // Our onions are counted (8 in a bag); a search found the same item sold by weight.
    await pool.query("UPDATE products SET kroger_product_id = 'K-ONION' WHERE id = 'onion-yellow'");
    const store = new PgUserRecipeStore(pool);
    const id = await store.create({
      name: 'Onion test',
      mealType: 'dinner',
      servings: 1,
      servingSize: null,
      nutrition: { calories: 100, proteinG: 0, carbsG: 0, fatG: 0 },
      nutritionEstimated: false,
      prepMinutes: 0,
      steps: [],
      ingredients: [
        { productId: 'kroger:K-ONION', quantity: 340, display: '2 onions' },
        { productId: 'garlic', quantity: 2, display: '2 cloves garlic' },
      ],
      unpricedIngredients: [],
      link: null,
      newProducts: [
        {
          id: 'kroger:K-ONION',
          name: 'Yellow onions, 3 lb',
          krogerProductId: 'K-ONION',
          searchTerm: 'onion',
          packageSize: 1361,
          unit: 'g',
          section: 'produce',
          isStaple: false,
          contains: [],
        },
      ],
    });
    const { rows } = await pool.query(
      'SELECT product_id, quantity FROM recipe_ingredients WHERE recipe_id = $1 ORDER BY position',
      [id],
    );
    // 340 g of a 1361 g bag is a quarter of the bag: 2 of its 8 onions.
    expect(rows).toEqual([
      { product_id: 'onion-yellow', quantity: 2 },
      { product_id: 'garlic', quantity: 2 },
    ]);
    const { rowCount } = await pool.query("SELECT 1 FROM products WHERE id = 'kroger:K-ONION'");
    expect(rowCount).toBe(0);
    await store.remove(id);
  });

  it('refuses a recipe nothing in it can be bought for', async () => {
    const res = await request(app)
      .post('/recipes')
      .send({
        locationId: 'MOCK-001',
        name: 'Nothing',
        mealType: 'dinner',
        servings: 2,
        ingredients: ['1 tsp unicorn dust'],
        nutrition: { calories: 100 },
      })
      .expect(422);
    expect(res.body.error).toMatch(/matched a product/);
  });

  it('refuses a private link and validates the body', async () => {
    await request(app)
      .post('/recipes')
      .send({
        locationId: 'MOCK-001',
        name: 'Sneaky',
        mealType: 'dinner',
        servings: 2,
        ingredients: ['2 cups baby spinach'],
        link: { url: 'http://169.254.169.254/latest', siteName: 'x' },
      })
      .expect(422);
    const res = await request(app)
      .post('/recipes')
      .send({ locationId: 'MOCK-001', name: '', mealType: 'brunch', servings: 0, ingredients: [] })
      .expect(400);
    expect(res.body.issues.map((i: { path: string }) => i.path)).toEqual(
      expect.arrayContaining(['name', 'mealType', 'servings', 'ingredients']),
    );
  });

  it('deletes only the user’s own recipes', async () => {
    const curated = (await request(app).get('/recipes?origin=curated').expect(200)).body.recipes[0];
    await request(app).delete(`/recipes/${curated.id}`).expect(403);
    await request(app).delete(`/recipes/${importedId}`).expect(204);
    await request(app).get(`/recipes/${importedId}`).expect(404);
    await request(app).delete(`/recipes/${importedId}`).expect(404);
  });

  it('keeps user recipes when the curated seed runs again', async () => {
    const before = (await request(app).get('/recipes?origin=user')).body.recipes.length;
    const client = await pool.connect();
    try {
      await seed(client);
    } finally {
      client.release();
    }
    const after = (await request(app).get('/recipes?origin=user')).body.recipes.length;
    expect(after).toBe(before);
    expect(after).toBeGreaterThan(0);
  });
});

describe('User recipes API without a database', () => {
  it('is off unless configured', async () => {
    const app = createApp({
      kroger: new MockKrogerClient(seedProducts),
      recipes: {} as never,
      prices: {} as never,
      products: {} as never,
      krogerMode: 'mock',
    });
    await request(app).post('/recipes/import').send({ url: 'https://e.com' }).expect(404);
  });
});
