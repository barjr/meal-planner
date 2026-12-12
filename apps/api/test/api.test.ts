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

    it('plans a week within budget with a grouped shopping list', async () => {
      const res = await request(app).post('/plans').send(household).expect(200);
      const { plan, selection } = res.body;
      expect(plan.meals).toHaveLength(28);
      expect(plan.withinBudget).toBe(true);
      expect(plan.costCents).toBeLessThanOrEqual(15000);
      expect(plan.pricesAsOf).toEqual(expect.any(String));
      const sectionTotal = plan.shoppingList.sections
        .flatMap((s: { lines: Array<{ lineTotalCents: number }> }) => s.lines)
        .reduce((sum: number, l: { lineTotalCents: number }) => sum + l.lineTotalCents, 0);
      expect(sectionTotal).toBe(plan.costCents);
      expect(new Set(selection.dinner).size).toBe(7);
      // Snacks: whole servings per person, summed for the day.
      const snacks = plan.members.reduce(
        (n: number, m: { snacksPerDay: number }) => n + m.snacksPerDay,
        0,
      );
      for (const m of plan.meals.filter((x: { meal: string }) => x.meal === 'snack')) {
        expect(m.servings).toBe(snacks);
      }
      // Everyone eats one serving; each meal says what a serving is and its calories.
      for (const m of plan.meals.filter((x: { meal: string }) => x.meal !== 'snack')) {
        expect(m.servings).toBe(2);
        expect(m.servingSize).toEqual(expect.any(String));
        expect(m.calories).toBe(m.caloriesPerServing * 2);
      }
      // Alex is vegetarian, so no meat anywhere.
      const recipes = await request(app).get('/recipes?diets=vegetarian');
      const vegetarian = new Set(recipes.body.recipes.map((r: { id: string }) => r.id));
      for (const meal of plan.meals) expect(vegetarian.has(meal.recipeId)).toBe(true);
    });

    it('evaluates a user-edited plan', async () => {
      const { body } = await request(app).post('/plans').send(household).expect(200);
      const edited = { ...body.selection, dinner: [...body.selection.dinner] };
      const options = await request(app)
        .post('/plans/swap-options')
        .send({
          ...household,
          selection: body.selection,
          slot: { day: 0, meal: 'dinner' },
        })
        .expect(200);
      const alternative = options.body.options.find((o: { isCurrent: boolean }) => !o.isCurrent);
      edited.dinner[0] = alternative.recipeId;
      const ev = await request(app)
        .post('/plans/evaluate')
        .send({ ...household, selection: edited })
        .expect(200);
      expect(ev.body.plan.budgetLeftCents).toBe(alternative.budgetLeftCents);
    });

    it('gives back the cost of items marked on hand', async () => {
      const { body } = await request(app).post('/plans').send(household).expect(200);
      type Line = { productId: string; lineTotalCents: number | null; isStaple: boolean };
      const lines: Line[] = body.plan.shoppingList.sections.flatMap(
        (s: { lines: Line[] }) => s.lines,
      );
      const have = lines.find((l) => !l.isStaple && (l.lineTotalCents ?? 0) > 0)!;
      const ev = await request(app)
        .post('/plans/evaluate')
        .send({ ...household, selection: body.selection, onHand: [have.productId] })
        .expect(200);
      expect(ev.body.plan.costCents).toBe(body.plan.costCents - have.lineTotalCents!);
      expect(ev.body.plan.budgetLeftCents).toBe(body.plan.budgetLeftCents + have.lineTotalCents!);
      expect(ev.body.plan.shoppingList.totalCents).toBe(
        body.plan.shoppingList.totalCents - have.lineTotalCents!,
      );
    });

    it('rejects a malformed on-hand list', async () => {
      await request(app)
        .post('/plans')
        .send({ ...household, onHand: [''] })
        .expect(400);
    });

    it('prices a Discover recipe added to the week', async () => {
      const discover = {
        search: jest.fn(),
        get: jest.fn(),
        getForPlanning: jest.fn(async () => ({
          id: 715538,
          title: 'Bruschetta pasta',
          servings: 4,
          nutrition: { calories: 650, proteinG: 20, carbsG: 90, fatG: 18 },
          readyInMinutes: 35,
          ingredients: [
            {
              name: 'penne',
              original: '1 lb penne',
              amount: 1,
              unit: 'lb',
              metric: { amount: 453.6, unit: 'g' },
              aisle: 'Pasta and Rice',
            },
            {
              name: 'roma tomatoes',
              original: '4 roma tomatoes',
              amount: 280,
              unit: 'g',
              metric: null,
              aisle: 'Produce',
            },
            {
              name: 'truffle',
              original: '1 black truffle',
              amount: 1,
              unit: '',
              metric: null,
              aisle: null,
            },
          ],
        })),
      };
      const withDiscover = createApp({
        kroger,
        recipes: new DbRecipeSource(pool),
        prices: new PriceService({
          kroger,
          cache: new PgPriceCache(pool),
          products: new ProductRepo(pool),
          ttlHours: 24,
          quoteKey: (p) => p.krogerProductId ?? p.id,
        }),
        products: new ProductRepo(pool),
        krogerMode: 'mock',
        discover,
      });
      const { body } = await request(withDiscover).post('/plans').send(household).expect(200);
      const edited = { ...body.selection, dinner: [...body.selection.dinner] };
      edited.dinner[2] = 'spoonacular:dinner:715538';
      const ev = await request(withDiscover)
        .post('/plans/evaluate')
        .send({ ...household, selection: edited })
        .expect(200);
      const dinner = ev.body.plan.meals.find(
        (m: { day: number; meal: string }) => m.day === 2 && m.meal === 'dinner',
      );
      expect(dinner).toMatchObject({
        recipeId: 'spoonacular:dinner:715538',
        name: 'Bruschetta pasta',
        caloriesPerServing: 650,
      });
      const usedBy = ev.body.plan.shoppingList.sections
        .flatMap((s: { lines: Array<{ productId: string; usedBy: string[] }> }) => s.lines)
        .filter((l: { usedBy: string[] }) => l.usedBy.includes('spoonacular:dinner:715538'))
        .map((l: { productId: string }) => l.productId);
      expect(usedBy).toEqual(expect.arrayContaining(['penne', 'tomato-roma']));
      expect(ev.body.notPriced).toEqual([
        {
          recipeId: 'spoonacular:dinner:715538',
          name: 'Bruschetta pasta',
          ingredients: ['truffle'],
        },
      ]);

      // It's offered when swapping that slot, and the planner's errors use its title.
      const options = await request(withDiscover)
        .post('/plans/swap-options')
        .send({ ...household, selection: edited, slot: { day: 2, meal: 'dinner' } })
        .expect(200);
      expect(options.body.options.find((o: { isCurrent: boolean }) => o.isCurrent).name).toBe(
        'Bruschetta pasta',
      );
      const asLunch = { ...edited, lunch: [...edited.lunch] };
      asLunch.lunch[3] = 'spoonacular:dinner:715538';
      const wrong = await request(withDiscover)
        .post('/plans/evaluate')
        .send({ ...household, selection: asLunch })
        .expect(422);
      expect(wrong.body.error).toContain('"Bruschetta pasta"');
    });

    it('flags over-budget swaps rather than hiding them', async () => {
      const { body } = await request(app).post('/plans').send(household).expect(200);
      const tight = { ...household, budgetCents: body.plan.costCents };
      const res = await request(app)
        .post('/plans/swap-options')
        .send({
          ...tight,
          selection: body.selection,
          slot: { day: 1, meal: 'dinner' },
        })
        .expect(200);
      expect(res.body.options.length).toBeGreaterThan(1);
      expect(res.body.options.some((o: { overBudget: boolean }) => o.overBudget)).toBe(true);
    });

    it('cooks with substitutes at a store with gaps', async () => {
      const res = await request(app)
        .post('/plans')
        .send({ ...household, locationId: 'MOCK-002' })
        .expect(200);
      const productIds = res.body.plan.shoppingList.sections.flatMap(
        (s: { lines: Array<{ productId: string }> }) => s.lines.map((l) => l.productId),
      );
      expect(productIds).not.toContain('kale-chopped');
      expect(productIds).not.toContain('avocado');
    });

    it('returns 422 for a plan that breaks a diet', async () => {
      const { body } = await request(app).post('/plans').send(household).expect(200);
      const edited = { ...body.selection, dinner: [...body.selection.dinner] };
      edited.dinner[0] = 'turkey-chili'; // Alex is vegetarian
      const res = await request(app)
        .post('/plans/evaluate')
        .send({ ...household, selection: edited })
        .expect(422);
      expect(res.body.error).toMatch(/doesn't fit/);
    });

    it('validates the request body', async () => {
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
