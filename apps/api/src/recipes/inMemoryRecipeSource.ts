import { recipeDietTags, type Product, type Recipe } from '@meal-planner/core';
import type {
  RecipeOrigin,
  RecipeQuery,
  RecipeSource,
  RecipeSummary,
  SourcedRecipe,
} from './recipeSource';

/**
 * Recipes held in memory: the second adapter at the recipe seam, beside the database.
 * Tests use it with the seed data to exercise planning without Postgres.
 */
export class InMemoryRecipeSource implements RecipeSource {
  readonly name = 'memory';
  private readonly recipes: SourcedRecipe[];

  constructor(
    recipes: ReadonlyArray<Recipe & { origin?: RecipeOrigin }>,
    products: ReadonlyMap<string, Pick<Product, 'contains'>>,
  ) {
    this.recipes = [...recipes]
      .sort((a, b) => a.mealType.localeCompare(b.mealType) || a.name.localeCompare(b.name))
      .map((r) => ({
        ...r,
        dietTags: recipeDietTags(r, products),
        origin: r.origin ?? 'curated',
        link: null,
        nutritionEstimated: false,
        unpricedIngredients: [],
      }));
  }

  async list(query: RecipeQuery = {}): Promise<RecipeSummary[]> {
    return (await this.getAll(query)).map((r) => ({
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
      origin: r.origin,
    }));
  }

  async get(id: string): Promise<SourcedRecipe | null> {
    return this.recipes.find((r) => r.id === id) ?? null;
  }

  async getAll(query: RecipeQuery = {}): Promise<SourcedRecipe[]> {
    const diets = query.diets ?? [];
    return this.recipes.filter(
      (r) =>
        (!query.mealType || r.mealType === query.mealType) &&
        (!query.trendingOnly || r.isTrending) &&
        (!query.origin || r.origin === query.origin) &&
        diets.every((d) => r.dietTags.includes(d)),
    );
  }
}
