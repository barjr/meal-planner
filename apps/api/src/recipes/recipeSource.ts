import type {
  DietTag,
  MealType,
  Nutrition,
  Product,
  Recipe,
  RecipeIngredient,
} from '@meal-planner/core';

/** Where a recipe came from: our curated set, or added by the user (by hand or from a link). */
export const RECIPE_ORIGINS = ['curated', 'user'] as const;
export type RecipeOrigin = (typeof RECIPE_ORIGINS)[number];

export interface RecipeQuery {
  origin?: RecipeOrigin;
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
  origin: RecipeOrigin;
}

/** A recipe as the API serves it: the planner's Recipe plus where it came from. */
export type SourcedRecipe = Recipe & {
  dietTags: DietTag[];
  origin: RecipeOrigin;
  /**
   * The original page of an imported recipe. Its steps are never stored; the app links
   * here for them ("View full recipe on <site>").
   */
  link: { url: string; siteName: string } | null;
  /** True when calories and macros were estimated from the ingredients. */
  nutritionEstimated: boolean;
  /** Ingredient lines that couldn't be matched to a product, so aren't on the shopping list. */
  unpricedIngredients: string[];
};

/**
 * Anything that can supply recipes to the planner. Our database implements it, and an
 * in-memory adapter serves the seed data in tests. A Spoonacular-backed source could be
 * added alongside without touching the planner, as long as it maps ingredients to our
 * products.
 */
export interface RecipeSource {
  readonly name: string;
  list(query?: RecipeQuery): Promise<RecipeSummary[]>;
  get(id: string): Promise<SourcedRecipe | null>;
  /** Full recipes in one call, for the planner. */
  getAll(query?: RecipeQuery): Promise<SourcedRecipe[]>;
}

export interface NewUserRecipe {
  name: string;
  mealType: MealType;
  servings: number;
  servingSize: string | null;
  nutrition: Nutrition;
  nutritionEstimated: boolean;
  prepMinutes: number;
  /** The user's own steps, for recipes added by hand. Imported recipes have none. */
  steps: string[];
  ingredients: RecipeIngredient[];
  unpricedIngredients: string[];
  link: { url: string; siteName: string } | null;
  /** Products found by live Kroger search that the ingredients use. */
  newProducts: Product[];
}

/**
 * A source the user can add recipes to. Kept apart from RecipeSource so read-only
 * sources (a recipe API, the curated set) don't have to pretend to support writes.
 */
export interface UserRecipeStore {
  /** Saves the recipe and returns its id. */
  create(recipe: NewUserRecipe): Promise<string>;
  /** Deletes a user recipe. False when there's no such user recipe. */
  remove(id: string): Promise<boolean>;
}
