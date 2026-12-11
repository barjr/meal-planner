import type { DietTag, MealType, Recipe } from '@meal-planner/core';

export interface RecipeQuery {
  mealType?: MealType;
  /** Only recipes that satisfy every listed restriction. */
  diets?: DietTag[];
  trendingOnly?: boolean;
}

export interface RecipeSummary {
  id: string;
  name: string;
  mealType: MealType;
  servings: number;
  /** What one serving looks like, e.g. "1 1/2 cups". */
  servingSize: string | null;
  calories: number;
  prepMinutes: number;
  dietTags: DietTag[];
  isTrending: boolean;
  creatorHandle: string | null;
}

/**
 * Anything that can supply recipes to the planner. Today only our curated database
 * implements it; a Spoonacular-backed source could be added alongside without
 * touching the planner, as long as it maps ingredients to our products.
 */
export interface RecipeSource {
  readonly name: string;
  list(query?: RecipeQuery): Promise<RecipeSummary[]>;
  get(id: string): Promise<(Recipe & { dietTags: DietTag[] }) | null>;
  /** Full recipes in one call, for the planner. */
  getAll(query?: RecipeQuery): Promise<Array<Recipe & { dietTags: DietTag[] }>>;
}
