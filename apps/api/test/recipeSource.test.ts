/**
 * The same checks against both adapters at the recipe seam: in memory always, and the
 * database when TEST_DATABASE_URL is set.
 */
import type { Pool } from 'pg';
import { seed } from '../seed/seed';
import { migrate } from '../src/db/migrate';
import { createPool } from '../src/db/pool';
import { DbRecipeSource } from '../src/recipes/dbRecipeSource';
import { InMemoryRecipeSource } from '../src/recipes/inMemoryRecipeSource';
import type { RecipeSource } from '../src/recipes/recipeSource';
import { seedProducts, seedRecipes } from '../src/seed-data';

const url = process.env.TEST_DATABASE_URL;
const describeDb = url ? describe : describe.skip;

const memory = () =>
  new InMemoryRecipeSource(seedRecipes, new Map(seedProducts.map((p) => [p.id, p])));

function recipeSourceContract(source: () => RecipeSource) {
  it('serves every seed recipe', async () => {
    const all = await source().getAll();
    expect(all.map((r) => r.id).sort()).toEqual(seedRecipes.map((r) => r.id).sort());
  });

  it('filters by meal type, trending and origin', async () => {
    const breakfasts = await source().getAll({ mealType: 'breakfast' });
    expect(breakfasts.length).toBeGreaterThan(0);
    expect(breakfasts.every((r) => r.mealType === 'breakfast')).toBe(true);

    const trending = await source().getAll({ trendingOnly: true });
    expect(trending.map((r) => r.id).sort()).toEqual(
      seedRecipes
        .filter((r) => r.isTrending)
        .map((r) => r.id)
        .sort(),
    );

    expect(await source().getAll({ origin: 'user' })).toEqual([]);
    expect(await source().getAll({ origin: 'curated' })).toHaveLength(seedRecipes.length);
  });

  it('keeps only recipes that suit every listed diet', async () => {
    const ids = (await source().getAll({ diets: ['vegetarian', 'gluten-free'] })).map((r) => r.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(ids).not.toContain('turkey-chili');
    expect(ids).not.toContain('pasta-primavera');
  });

  it('gets one recipe with its ingredients in order', async () => {
    const recipe = (await source().get('lentil-soup'))!;
    const seeded = seedRecipes.find((r) => r.id === 'lentil-soup')!;
    expect(recipe.ingredients).toEqual(seeded.ingredients);
    expect(recipe).toMatchObject({ origin: 'curated', servingSize: '1 1/2 cups' });
    expect(recipe.dietTags).toContain('vegan');
    expect(await source().get('nope')).toBeNull();
  });

  it('summarises recipes the same way it serves them', async () => {
    const [summary] = await source().list({ mealType: 'dinner' });
    const full = (await source().get(summary!.id))!;
    expect(summary).toMatchObject({
      name: full.name,
      calories: full.nutrition.calories,
      dietTags: full.dietTags,
      origin: full.origin,
    });
  });

  it('hands out copies, so callers cannot change what it serves', async () => {
    const first = (await source().get('lentil-soup'))!;
    first.ingredients.length = 0;
    expect((await source().get('lentil-soup'))!.ingredients.length).toBeGreaterThan(0);
  });
}

describe('InMemoryRecipeSource', () => {
  recipeSourceContract(memory);
});

describeDb('DbRecipeSource', () => {
  let pool: Pool;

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
  });

  afterAll(async () => {
    await pool?.end();
  });

  recipeSourceContract(() => new DbRecipeSource(pool));

  it('agrees with the in-memory adapter on diet tags', async () => {
    const tags = async (s: RecipeSource) =>
      Object.fromEntries((await s.getAll()).map((r) => [r.id, r.dietTags]));
    expect(await tags(new DbRecipeSource(pool))).toEqual(await tags(memory()));
  });
});
