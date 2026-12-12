import { randomBytes } from 'node:crypto';
import type { Product } from '@meal-planner/core';
import type { Pool, PoolClient } from 'pg';
import type { NewUserRecipe, UserRecipeStore } from '../recipes/recipeSource';

/** "Sheet-Pan Chicken & Veggies!" -> "sheet-pan-chicken-veggies" */
export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40)
      .replace(/-+$/, '') || 'recipe'
  );
}

/**
 * Saves products a live Kroger search found, reusing any product we already have for
 * the same Kroger item. Returns the id each product ended up under.
 */
async function saveProducts(client: PoolClient, products: readonly Product[]) {
  const idFor = new Map<string, { id: string; scale: number }>();
  for (const p of products) {
    if (p.krogerProductId) {
      const { rows } = await client.query<{ id: string; unit: string; package_size: number }>(
        'SELECT id, unit, package_size FROM products WHERE kroger_product_id = $1',
        [p.krogerProductId],
      );
      const existing = rows[0];
      if (existing) {
        // Same Kroger item, but our row may count it differently (8 onions, not 1.4 kg):
        // carry the amount over as a share of the package.
        const scale = existing.unit === p.unit ? 1 : Number(existing.package_size) / p.packageSize;
        idFor.set(p.id, { id: existing.id, scale });
        continue;
      }
    }
    await client.query(
      `INSERT INTO products (id, name, kroger_product_id, search_term, package_size, unit, section, is_staple, contains)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (id) DO NOTHING`,
      [
        p.id,
        p.name.slice(0, 200),
        p.krogerProductId,
        p.searchTerm.slice(0, 100),
        p.packageSize,
        p.unit,
        p.section,
        p.isStaple,
        p.contains,
      ],
    );
    idFor.set(p.id, { id: p.id, scale: 1 });
  }
  return idFor;
}

/** User recipes in the same tables as the curated set, marked source = 'user'. */
export class PgUserRecipeStore implements UserRecipeStore {
  constructor(private readonly pool: Pool) {}

  async create(r: NewUserRecipe): Promise<string> {
    const id = `user-${slugify(r.name)}-${randomBytes(3).toString('hex')}`;
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const idFor = await saveProducts(client, r.newProducts);
      await client.query(
        `INSERT INTO recipes (id, name, meal_type, servings, serving_size, calories, protein_g, carbs_g, fat_g,
                              prep_minutes, steps, source, source_url, source_site, nutrition_estimated,
                              unpriced_ingredients)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, 'user', $12, $13, $14, $15)`,
        [
          id,
          r.name,
          r.mealType,
          r.servings,
          r.servingSize,
          r.nutrition.calories,
          r.nutrition.proteinG,
          r.nutrition.carbsG,
          r.nutrition.fatG,
          r.prepMinutes,
          JSON.stringify(r.steps),
          r.link?.url ?? null,
          r.link?.siteName ?? null,
          r.nutritionEstimated,
          JSON.stringify(r.unpricedIngredients),
        ],
      );
      // Two products can collapse into one existing product; merge them again.
      const merged = new Map<string, { quantity: number; display: string }>();
      for (const ing of r.ingredients) {
        const target = idFor.get(ing.productId) ?? { id: ing.productId, scale: 1 };
        const productId = target.id;
        const quantity = Math.max(0.01, Math.round(ing.quantity * target.scale * 100) / 100);
        const prev = merged.get(productId);
        merged.set(
          productId,
          prev
            ? {
                quantity: prev.quantity + quantity,
                display: `${prev.display}; ${ing.display}`.slice(0, 300),
              }
            : { quantity, display: ing.display },
        );
      }
      let position = 0;
      for (const [productId, ing] of merged) {
        await client.query(
          `INSERT INTO recipe_ingredients (recipe_id, product_id, position, quantity, display)
           VALUES ($1, $2, $3, $4, $5)`,
          [id, productId, position++, ing.quantity, ing.display],
        );
      }
      await client.query('COMMIT');
      return id;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async remove(id: string): Promise<boolean> {
    const { rowCount } = await this.pool.query(
      "DELETE FROM recipes WHERE id = $1 AND source = 'user'",
      [id],
    );
    return (rowCount ?? 0) > 0;
  }
}
