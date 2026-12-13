/**
 * End-to-end tests of the HTTP API against a real Postgres database, with the mock
 * Kroger client. Needs TEST_DATABASE_URL; the database is wiped and re-seeded.
 */
import type { Pool } from 'pg';
import request from 'supertest';
import { seed } from '../seed/seed';
import { createApp } from '../src/app';
import { PgSessionStore } from '../src/cart/sessions';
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

  it('allows cross-origin reads for the Expo web preview', async () => {
    const res = await request(app).options('/plans').expect(204);
    expect(res.headers['access-control-allow-origin']).toBe('*');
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
      expect(
        res.body.recipe.ingredients.map(({ name: _name, ...rest }: { name: string }) => rest),
      ).toEqual(seeded.ingredients);
      expect(res.body.recipe.ingredients[0].name).toBe(
        seedProducts.find((p) => p.id === 'lentils-dry')!.name,
      );
      expect(res.body.recipe.steps).toEqual(seeded.steps);
      expect(res.body.recipe.dietTags).toContain('vegan');
      expect(res.body.recipe.servingSize).toBe('1 1/2 cups');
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

  // Planning and costing logic is tested in storePlanner.test.ts without a database.
  // These check the HTTP surface against Postgres: status codes and response shapes.
  describe('GET /recipes/:id/cost', () => {
    it('costs a recipe at a store', async () => {
      const res = await request(app)
        .get('/recipes/lentil-soup/cost?locationId=MOCK-001&servings=4')
        .expect(200);
      expect(res.body).toMatchObject({
        recipeId: 'lentil-soup',
        locationId: 'MOCK-001',
        servings: 4,
        totalCents: expect.any(Number),
        unavailableProductIds: [],
        pricesAsOf: expect.any(String),
      });
      expect(res.body.lines[0]).toEqual(
        expect.objectContaining({ productId: expect.any(String), status: 'ok', stale: false }),
      );
    });

    it('404s on an unknown recipe', async () => {
      await request(app).get('/recipes/nope/cost?locationId=MOCK-001').expect(404);
    });

    it('requires a location', async () => {
      await request(app).get('/recipes/lentil-soup/cost').expect(400);
    });
  });

  describe('POST /plans', () => {
    const household = {
      locationId: 'MOCK-001',
      budgetCents: 15000,
      members: [
        { name: 'Sam', dailyCalories: 2200 },
        { name: 'Alex', dailyCalories: 1800, restrictions: ['vegetarian'] },
      ],
      seed: 3,
    };

    it('plans a week from the database', async () => {
      const res = await request(app).post('/plans').send(household).expect(200);
      expect(Object.keys(res.body).sort()).toEqual(
        ['excluded', 'plan', 'selection', 'stats', 'warnings'].sort(),
      );
      expect(res.body.plan.meals).toHaveLength(28);
      const meal = res.body.plan.meals[0];
      expect(meal.nutritionPerServing.calories).toBe(meal.caloriesPerServing);
      expect(Object.keys(meal.nutritionPerServing).sort()).toEqual([
        'calories',
        'carbsG',
        'fatG',
        'proteinG',
      ]);
      expect(res.body.plan.withinBudget).toBe(true);
      expect(res.body.plan.shoppingList.sections.length).toBeGreaterThan(0);
    });

    it('evaluates and offers swaps for an edited week', async () => {
      const { body } = await request(app).post('/plans').send(household).expect(200);
      const options = await request(app)
        .post('/plans/swap-options')
        .send({ ...household, selection: body.selection, slot: { day: 0, meal: 'dinner' } })
        .expect(200);
      expect(options.body.slot).toEqual({ day: 0, meal: 'dinner' });
      const alternative = options.body.options.find((o: { isCurrent: boolean }) => !o.isCurrent);
      const edited = { ...body.selection, dinner: [...body.selection.dinner] };
      edited.dinner[0] = alternative.recipeId;
      const ev = await request(app)
        .post('/plans/evaluate')
        .send({ ...household, selection: edited })
        .expect(200);
      expect(ev.body.selection).toEqual(edited);
      expect(ev.body.notPriced).toEqual([]);
      expect(ev.body.plan.budgetLeftCents).toBe(alternative.budgetLeftCents);
    });

    it('returns 422 with the recipe named for a plan that breaks a diet', async () => {
      const { body } = await request(app).post('/plans').send(household).expect(200);
      const edited = { ...body.selection, dinner: [...body.selection.dinner] };
      edited.dinner[0] = 'turkey-chili'; // Alex is vegetarian
      const res = await request(app)
        .post('/plans/evaluate')
        .send({ ...household, selection: edited })
        .expect(422);
      expect(res.body.error).toMatch(/^"Turkey bean chili" doesn't fit/);
    });

    it('returns 503 when a week uses Discover but it is not set up', async () => {
      const { body } = await request(app).post('/plans').send(household).expect(200);
      const edited = { ...body.selection, dinner: [...body.selection.dinner] };
      edited.dinner[2] = 'spoonacular:dinner:715538';
      await request(app)
        .post('/plans/evaluate')
        .send({ ...household, selection: edited })
        .expect(503);
    });

    it('plans for a member with a goal and returns their macro targets', async () => {
      const { body } = await request(app)
        .post('/plans')
        .send({
          ...household,
          members: [
            { name: 'Sam', dailyCalories: 2200, goal: { goal: 'cutting', bodyWeightLb: 180 } },
            household.members[1],
          ],
        })
        .expect(200);
      const [sam, alex] = body.plan.members;
      expect(sam.goal).toBe('cutting');
      expect(sam.dailyTargets).toEqual({ calories: 1760, proteinG: 180, carbsG: 140, fatG: 53 });
      expect(Number.isInteger(sam.plannedMacros.proteinG)).toBe(true);
      expect(sam.targetMacros.proteinG).toBe(Math.round(180 * 7 * 0.9));
      expect(alex.goal).toBeNull();
      expect(alex.targetMacros).toBeNull();
      expect(typeof body.plan.macroError).toBe('number');
      expect(body.plan.macrosPlanned.proteinG).toBeGreaterThan(0);
    });

    it('evaluates and offers swaps with goals and overrides', async () => {
      const withGoals = {
        ...household,
        members: [
          {
            name: 'Sam',
            dailyCalories: 2200,
            goal: { goal: 'bulking', overrides: { proteinG: 170 } },
          },
          { ...household.members[1], goal: null },
        ],
      };
      const { body } = await request(app).post('/plans').send(withGoals).expect(200);
      expect(body.plan.members[0].dailyTargets.proteinG).toBe(170);
      expect(body.plan.members[1].goal).toBeNull();
      const ev = await request(app)
        .post('/plans/evaluate')
        .send({ ...withGoals, selection: body.selection })
        .expect(200);
      expect(ev.body.plan.macroError).toBe(body.plan.macroError);
      expect(ev.body.plan.members[0].targetMacros).toEqual(body.plan.members[0].targetMacros);
      const swaps = await request(app)
        .post('/plans/swap-options')
        .send({ ...withGoals, selection: body.selection, slot: { day: 1, meal: 'dinner' } })
        .expect(200);
      const current = swaps.body.options.find((o: { isCurrent: boolean }) => o.isCurrent);
      expect(current.proteinPlanned).toBe(body.plan.macrosPlanned.proteinG);
      expect(current.macroError).toBe(body.plan.macroError);
    });

    it('validates the request body', async () => {
      for (const goal of [
        { goal: 'cutting', overrides: { proteinG: -1 } },
        { goal: 'cutting', overrides: { carbsG: 2000 } },
        { goal: 'cutting', overrides: { fatG: 10, sugarG: 5 } },
        { goal: 'shredding' },
        { goal: 'cutting', bodyWeightLb: 10 },
        { goal: 'cutting', overrides: { calories: 100 } },
        { goal: 'cutting', extra: true },
      ]) {
        await request(app)
          .post('/plans')
          .send({ ...household, members: [{ name: 'Sam', dailyCalories: 2200, goal }] })
          .expect(400);
      }
      await request(app)
        .post('/plans')
        .send({ ...household, members: [] })
        .expect(400);
      await request(app)
        .post('/plans')
        .send({ ...household, budgetCents: -5 })
        .expect(400);
      await request(app)
        .post('/plans')
        .send({ ...household, onHand: [''] })
        .expect(400);
      await request(app)
        .post('/plans')
        .set('Content-Type', 'application/json')
        .send('{bad json')
        .expect(400);
    });
  });

  describe('Kroger sessions in Postgres', () => {
    it('stores tokens under a hashed id, updates and deletes them', async () => {
      const store = new PgSessionStore(pool);
      const tokens = { accessToken: 'a', refreshToken: 'r', expiresAt: 1_800_000_000_000 };
      const id = await store.create(tokens);
      expect(await store.get(id)).toEqual(tokens);
      const { rows } = await pool.query('SELECT id_hash FROM kroger_sessions');
      expect(rows.map((r) => r.id_hash)).not.toContain(id);
      await store.update(id, { ...tokens, accessToken: 'b' });
      expect((await store.get(id))!.accessToken).toBe('b');
      await store.delete(id);
      expect(await store.get(id)).toBeNull();
      expect(await store.get('unknown')).toBeNull();
    });
  });
});
