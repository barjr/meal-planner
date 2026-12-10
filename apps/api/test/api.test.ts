/**
 * End-to-end tests of the HTTP API against a real Postgres database, with the mock
 * Kroger client. Needs TEST_DATABASE_URL; the database is wiped and re-seeded.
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
import { seedProducts, seedRecipes } from '../src/seed-data';

const url = process.env.TEST_DATABASE_URL;
const describeDb = url ? describe : describe.skip;
if (!url) console.warn('TEST_DATABASE_URL not set: skipping API integration tests');

describeDb('API (integration)', () => {
  let pool: Pool;
  let kroger: MockKrogerClient;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    pool = createPool(url!);
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await migrate(pool);
    const client = await pool.connect();
    try {
      await seed(client);
      // Seeding twice must be harmless.
      await seed(client);
    } finally {
      client.release();
    }
    const products = new ProductRepo(pool);
    kroger = new MockKrogerClient(seedProducts);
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
    });
  });

  afterAll(async () => {
    await pool?.end();
  });

  it('reports health and Kroger mode', async () => {
    const res = await request(app).get('/health').expect(200);
    expect(res.body).toEqual({ ok: true, krogerMode: 'mock' });
  });

  describe('GET /stores', () => {
    it('lists stores near a ZIP', async () => {
      const res = await request(app).get('/stores?zip=45202&limit=2').expect(200);
      expect(res.body.stores).toHaveLength(2);
      expect(res.body.stores[0]).toHaveProperty('locationId');
    });

    it('rejects a malformed ZIP', async () => {
      const res = await request(app).get('/stores?zip=4520').expect(400);
      expect(res.body.issues[0].path).toBe('zip');
    });
  });

  describe('GET /recipes', () => {
    it('lists every seeded recipe', async () => {
      const res = await request(app).get('/recipes').expect(200);
      expect(res.body.recipes).toHaveLength(seedRecipes.length);
    });

    it('filters by meal type', async () => {
      const res = await request(app).get('/recipes?mealType=breakfast').expect(200);
      expect(res.body.recipes.length).toBeGreaterThan(0);
      expect(res.body.recipes.every((r: { mealType: string }) => r.mealType === 'breakfast')).toBe(
        true,
      );
    });

    it('filters by combined diets', async () => {
      const res = await request(app).get('/recipes?diets=vegetarian,gluten-free').expect(200);
      expect(res.body.recipes.length).toBeGreaterThan(0);
      for (const r of res.body.recipes) {
        expect(r.dietTags).toEqual(expect.arrayContaining(['vegetarian', 'gluten-free']));
      }
      const ids = res.body.recipes.map((r: { id: string }) => r.id);
      expect(ids).not.toContain('turkey-chili');
      expect(ids).not.toContain('pasta-primavera');
    });

    it('rejects an unknown diet', async () => {
      await request(app).get('/recipes?diets=keto').expect(400);
    });

    it('returns a full recipe with ordered ingredients', async () => {
      const res = await request(app).get('/recipes/lentil-soup').expect(200);
      const seeded = seedRecipes.find((r) => r.id === 'lentil-soup')!;
      expect(res.body.recipe.ingredients).toEqual(seeded.ingredients);
      expect(res.body.recipe.steps).toEqual(seeded.steps);
      expect(res.body.recipe.dietTags).toContain('vegan');
    });

    it('404s on an unknown recipe', async () => {
      await request(app).get('/recipes/nope').expect(404);
    });
  });

  describe('GET /prices', () => {
    it('prices products and caches them in Postgres', async () => {
      const before = kroger.calls.length;
      const res = await request(app)
        .get('/prices?locationId=MOCK-001&productIds=avocado,lime')
        .expect(200);
      expect(res.body.prices).toHaveLength(2);
      expect(res.body.prices[0]).toMatchObject({ productId: 'avocado', status: 'ok' });
      expect(res.body.prices[0].price.fetchedAt).toEqual(expect.any(String));

      await request(app).get('/prices?locationId=MOCK-001&productIds=avocado,lime').expect(200);
      expect(kroger.calls.length).toBe(before + 1);
      const { rows } = await pool.query(
        'SELECT count(*)::int AS n FROM price_cache WHERE location_id = $1',
        ['MOCK-001'],
      );
      expect(rows[0].n).toBeGreaterThanOrEqual(2);
    });

    it('substitutes a product the store does not carry', async () => {
      const res = await request(app)
        .get('/prices?locationId=MOCK-002&productIds=kale-chopped')
        .expect(200);
      expect(res.body.prices[0]).toMatchObject({
        status: 'substituted',
        substituteProductId: 'spinach-baby',
      });
    });

    it('rejects unknown product ids', async () => {
      await request(app).get('/prices?locationId=MOCK-001&productIds=unicorn').expect(400);
    });

    it('requires a location', async () => {
      await request(app).get('/prices?productIds=avocado').expect(400);
    });
  });

  describe('GET /recipes/:id/cost', () => {
    it('costs a recipe in whole packages with staples', async () => {
      const res = await request(app)
        .get('/recipes/lentil-soup/cost?locationId=MOCK-001')
        .expect(200);
      const broth = res.body.lines.find(
        (l: { productId: string }) => l.productId === 'vegetable-broth',
      );
      expect(broth).toMatchObject({ packages: 2, lineTotalCents: 398 });
      const salt = res.body.lines.find((l: { productId: string }) => l.productId === 'salt');
      expect(salt).toMatchObject({ packages: 1, isStaple: true });
      const sum = res.body.lines.reduce(
        (s: number, l: { lineTotalCents: number }) => s + l.lineTotalCents,
        0,
      );
      expect(res.body.totalCents).toBe(sum);
      expect(res.body.unavailableProductIds).toEqual([]);
      expect(res.body.pricesAsOf).toEqual(expect.any(String));
    });

    it('scales to the requested servings', async () => {
      const four = await request(app)
        .get('/recipes/turkey-chili/cost?locationId=MOCK-001&servings=6')
        .expect(200);
      const twelve = await request(app)
        .get('/recipes/turkey-chili/cost?locationId=MOCK-001&servings=12')
        .expect(200);
      const turkey = (body: { lines: Array<{ productId: string; packages: number }> }) =>
        body.lines.find((l) => l.productId === 'ground-turkey')!.packages;
      expect(turkey(four.body)).toBe(2);
      expect(turkey(twelve.body)).toBe(4);
    });

    it('cooks with a substitute and flags what cannot be bought', async () => {
      // At MOCK-002 avocados are out of stock with no substitute.
      const res = await request(app)
        .get('/recipes/black-bean-tacos/cost?locationId=MOCK-002')
        .expect(200);
      expect(res.body.unavailableProductIds).toEqual(['avocado']);

      const kale = await request(app)
        .get('/recipes/kale-quinoa-salad/cost?locationId=MOCK-002')
        .expect(200);
      const line = kale.body.lines.find(
        (l: { productId: string }) => l.productId === 'spinach-baby',
      );
      expect(line).toMatchObject({ status: 'substituted', substitutesFor: 'kale-chopped' });
      expect(line.lineTotalCents).toBeGreaterThan(0);
    });
  });
});
