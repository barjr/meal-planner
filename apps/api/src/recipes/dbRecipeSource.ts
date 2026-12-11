import {
  recipeDietTags,
  type DietTag,
  type MealType,
  type Product,
  type Recipe,
} from '@meal-planner/core';
import type { Pool } from 'pg';
import { ProductRepo } from '../products/productRepo';
import type { RecipeQuery, RecipeSource, RecipeSummary } from './recipeSource';

interface RecipeRow {
  id: string;
  name: string;
  meal_type: MealType;
  servings: number;
  serving_size: string | null;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  prep_minutes: number;
  steps: string[];
  creator_handle: string | null;
  creator_profile_url: string | null;
  creator_video_url: string | null;
  is_trending: boolean;
  ingredients: Array<{ productId: string; quantity: number; display: string }>;
}

type FullRecipe = Recipe & { dietTags: DietTag[] };

/** Recipes stored in our own Postgres database (the curated set). */
export class DbRecipeSource implements RecipeSource {
  readonly name = 'curated';
  private readonly products: ProductRepo;

  constructor(private readonly pool: Pool) {
    this.products = new ProductRepo(pool);
  }

  async list(query: RecipeQuery = {}): Promise<RecipeSummary[]> {
    const recipes = await this.getAll(query);
    return recipes.map((r) => ({
      id: r.id,
      name: r.name,
      mealType: r.mealType,
      servings: r.servings,
      servingSize: r.servingSize ?? null,
      calories: r.nutrition.calories,
      prepMinutes: r.prepMinutes,
      dietTags: r.dietTags,
      isTrending: r.isTrending,
      creatorHandle: r.creator?.handle ?? null,
    }));
  }

  async get(id: string): Promise<FullRecipe | null> {
    const [recipe] = await this.load('WHERE r.id = $1', [id]);
    return recipe ?? null;
  }

  async getAll(query: RecipeQuery = {}): Promise<FullRecipe[]> {
    const where: string[] = [];
    const params: unknown[] = [];
    if (query.mealType) {
      params.push(query.mealType);
      where.push(`r.meal_type = $${params.length}`);
    }
    if (query.trendingOnly) where.push('r.is_trending');
    const recipes = await this.load(where.length ? `WHERE ${where.join(' AND ')}` : '', params);
    const diets = query.diets ?? [];
    return recipes.filter((r) => diets.every((d) => r.dietTags.includes(d)));
  }

  private async load(where: string, params: unknown[]): Promise<FullRecipe[]> {
    const { rows } = await this.pool.query<RecipeRow>(
      `SELECT r.*,
              COALESCE(json_agg(json_build_object(
                'productId', ri.product_id, 'quantity', ri.quantity, 'display', ri.display)
                ORDER BY ri.position) FILTER (WHERE ri.product_id IS NOT NULL), '[]') AS ingredients
       FROM recipes r
       LEFT JOIN recipe_ingredients ri ON ri.recipe_id = r.id
       ${where}
       GROUP BY r.id
       ORDER BY r.meal_type, r.name`,
      params,
    );
    if (rows.length === 0) return [];
    const productIds = [...new Set(rows.flatMap((r) => r.ingredients.map((i) => i.productId)))];
    const products = new Map<string, Product>(
      (await this.products.byIds(productIds)).map((p) => [p.id, p]),
    );
    return rows.map((row) => {
      const recipe = rowToRecipe(row);
      return { ...recipe, dietTags: recipeDietTags(recipe, products) };
    });
  }
}

function rowToRecipe(r: RecipeRow): Recipe {
  return {
    id: r.id,
    name: r.name,
    mealType: r.meal_type,
    servings: r.servings,
    ...(r.serving_size ? { servingSize: r.serving_size } : {}),
    nutrition: { calories: r.calories, proteinG: r.protein_g, carbsG: r.carbs_g, fatG: r.fat_g },
    prepMinutes: r.prep_minutes,
    steps: r.steps,
    ingredients: r.ingredients.map((i) => ({ ...i, quantity: Number(i.quantity) })),
    creator:
      r.creator_handle && r.creator_profile_url && r.creator_video_url
        ? {
            handle: r.creator_handle,
            profileUrl: r.creator_profile_url,
            videoUrl: r.creator_video_url,
          }
        : null,
    isTrending: r.is_trending,
  };
}
