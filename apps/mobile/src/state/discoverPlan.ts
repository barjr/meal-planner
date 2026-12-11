import type { MealType } from '@meal-planner/core';
import type { Selection } from '../api/types';

/**
 * Discover (Spoonacular) recipes in a week plan. The plan keeps only
 * "spoonacular:<meal>:<id>", which Spoonacular's terms allow us to store; the server
 * looks the recipe up again whenever the week is priced.
 */
const DISCOVER_ID = /^spoonacular:(breakfast|lunch|dinner|snack):(\d+)$/;

export function discoverRecipeId(meal: MealType, spoonacularId: number): string {
  return `spoonacular:${meal}:${spoonacularId}`;
}

/** The Spoonacular id of a plan recipe, or null for one of our own recipes. */
export function spoonacularIdOf(recipeId: string): number | null {
  const m = DISCOVER_ID.exec(recipeId);
  return m ? Number(m[2]) : null;
}

/** The screen that shows a plan recipe: ours, or the live Discover page. */
export function recipeHref(recipeId: string): string {
  const id = spoonacularIdOf(recipeId);
  return id === null ? `/recipe/${recipeId}` : `/discover/${id}`;
}

export function hasDiscoverRecipes(selection: Selection): boolean {
  return [...selection.breakfast, ...selection.lunch, ...selection.dinner, ...selection.snack].some(
    (id) => id !== null && spoonacularIdOf(id) !== null,
  );
}

/** The week with one meal replaced. A lunch that was leftovers becomes this recipe. */
export function placeRecipe(
  selection: Selection,
  day: number,
  meal: 'breakfast' | 'lunch' | 'dinner',
  recipeId: string,
): Selection {
  const next: Selection = {
    breakfast: [...selection.breakfast],
    lunch: [...selection.lunch],
    dinner: [...selection.dinner],
    snack: [...selection.snack],
  };
  next[meal][day] = recipeId;
  return next;
}
