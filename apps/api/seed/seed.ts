import type { PoolClient } from 'pg';
import { loadConfig } from '../src/config';
import { createPool } from '../src/db/pool';
import { migrate } from '../src/db/migrate';
import { seedProducts, seedRecipes, seedSubstitutes, type SeedProduct } from '../src/seed-data';
import type { Recipe } from '@meal-planner/core';

/**
 * Loads the curated products and recipes. Idempotent: rows are upserted by id, and a
 * recipe's ingredient list is replaced, so editing seed data and re-running is safe.
 * Kroger product ids already mapped in the database are kept when the seed file has none.
 */
export async function seed(
  client: PoolClient,
  data: { products: SeedProduct[]; recipes: Recipe[]; substitutes: Array<[string, string[]]> } = {
    products: seedProducts,
    recipes: seedRecipes,
    substitutes: seedSubstitutes,
  },
): Promise<{ products: number; recipes: number }> {
  await client.query('BEGIN');
  try {
    for (const p of data.products) {
      await client.query(
        `INSERT INTO products (id, name, kroger_product_id, search_term, package_size, unit, section, is_staple, contains)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           kroger_product_id = COALESCE(EXCLUDED.kroger_product_id, products.kroger_product_id),
           search_term = EXCLUDED.search_term, package_size = EXCLUDED.package_size,
           unit = EXCLUDED.unit, section = EXCLUDED.section, is_staple = EXCLUDED.is_staple,
           contains = EXCLUDED.contains, updated_at = now()`,
        [
          p.id,
          p.name,
          p.krogerProductId,
          p.searchTerm,
          p.packageSize,
          p.unit,
          p.section,
          p.isStaple,
          p.contains,
        ],
      );
    }

    await client.query('DELETE FROM product_substitutes');
    for (const [productId, subs] of data.substitutes) {
      for (const [i, subId] of subs.entries()) {
        await client.query(
          'INSERT INTO product_substitutes (product_id, substitute_id, rank) VALUES ($1, $2, $3)',
          [productId, subId, i + 1],
        );
      }
    }

    for (const r of data.recipes) {
      await client.query(
        `INSERT INTO recipes (id, name, meal_type, servings, calories, protein_g, carbs_g, fat_g, prep_minutes,
                              steps, creator_handle, creator_profile_url, creator_video_url, is_trending,
                              serving_size)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name, meal_type = EXCLUDED.meal_type, servings = EXCLUDED.servings,
           calories = EXCLUDED.calories, protein_g = EXCLUDED.protein_g, carbs_g = EXCLUDED.carbs_g,
           fat_g = EXCLUDED.fat_g, prep_minutes = EXCLUDED.prep_minutes, steps = EXCLUDED.steps,
           creator_handle = EXCLUDED.creator_handle, creator_profile_url = EXCLUDED.creator_profile_url,
           creator_video_url = EXCLUDED.creator_video_url, is_trending = EXCLUDED.is_trending,
           serving_size = EXCLUDED.serving_size`,
        [
          r.id,
          r.name,
          r.mealType,
          r.servings,
          r.nutrition.calories,
          r.nutrition.proteinG,
          r.nutrition.carbsG,
          r.nutrition.fatG,
          r.prepMinutes,
          JSON.stringify(r.steps),
          r.creator?.handle ?? null,
          r.creator?.profileUrl ?? null,
          r.creator?.videoUrl ?? null,
          r.isTrending,
          r.servingSize ?? null,
        ],
      );
      await client.query('DELETE FROM recipe_ingredients WHERE recipe_id = $1', [r.id]);
      for (const [i, ing] of r.ingredients.entries()) {
        await client.query(
          `INSERT INTO recipe_ingredients (recipe_id, product_id, position, quantity, display)
           VALUES ($1, $2, $3, $4, $5)`,
          [r.id, ing.productId, i, ing.quantity, ing.display],
        );
      }
    }
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  }
  return { products: data.products.length, recipes: data.recipes.length };
}

if (require.main === module) {
  const pool = createPool(loadConfig().DATABASE_URL);
  (async () => {
    await migrate(pool, console.info);
    const client = await pool.connect();
    try {
      const counts = await seed(client);
      console.info(`Seeded ${counts.products} products and ${counts.recipes} recipes.`);
    } finally {
      client.release();
    }
  })()
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
