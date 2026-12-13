import type {
  DailyTargets,
  DietTag,
  Goal,
  Macros,
  MealType,
  MemberGoal,
  StoreSection,
  UnitPrice,
} from '@meal-planner/core';

/** Response shapes of the meal planner API. Kept in one place so screens stay simple. */

export interface Store {
  locationId: string;
  name: string;
  chain: string;
  address: { line1: string; city: string; state: string; zipCode: string };
}

export interface Member {
  name: string;
  /** Maintenance calories; a goal adjusts them. */
  dailyCalories: number;
  restrictions: DietTag[];
  /** Optional; without one the person is planned for calories only. */
  goal?: MemberGoal;
}

export interface Selection {
  breakfast: string[];
  lunch: Array<string | null>;
  dinner: string[];
  snack: string[];
}

export interface Meal {
  day: number;
  meal: MealType;
  recipeId: string;
  name: string;
  isLeftover: boolean;
  /** Servings cooked: one per person. */
  servings: number;
  /** Calories for everyone at this meal. */
  calories: number;
  caloriesPerServing: number;
  /** One serving's calories and macros. Missing from plans saved by older versions. */
  nutritionPerServing?: { calories: number; proteinG: number; carbsG: number; fatG: number };
  /** What one serving looks like, e.g. "1 1/2 cups" or "2 tacos". */
  servingSize: string | null;
}

export interface ShoppingLine {
  productId: string;
  name: string;
  section: StoreSection;
  quantityUsed: number;
  packages: number;
  /** Price of one package. */
  unitPriceCents: number | null;
  /** Shelf-tag price per ounce, fluid ounce or item. */
  pricePerUnit: UnitPrice | null;
  lineTotalCents: number | null;
  isStaple: boolean;
  usedBy: string[];
}

export interface Plan {
  costCents: number;
  budgetCents: number;
  budgetLeftCents: number;
  withinBudget: boolean;
  caloriesPlanned: number;
  calorieTarget: number;
  members: Array<{
    name: string;
    /** Whole snack servings this person eats each day. */
    snacksPerDay: number;
    plannedCalories: number;
    targetCalories: number;
    /** The rest are missing from plans saved before goals existed. */
    goal?: Goal | null;
    dailyTargets?: DailyTargets | null;
    /** Weekly grams planned for this person. */
    plannedMacros?: Macros;
    /** Weekly grams to aim for, or null without a goal. */
    targetMacros?: Macros | null;
  }>;
  macrosPlanned?: Macros;
  macroError?: number | null;
  wasteCents: number;
  meals: Meal[];
  shoppingList: {
    totalCents: number;
    sections: Array<{ section: StoreSection; lines: ShoppingLine[] }>;
  };
  pricesAsOf: string | null;
  pricesStale: boolean;
}

/** Ingredients of a Discover recipe that couldn't be matched to a product at the store. */
export interface NotPriced {
  recipeId: string;
  name: string;
  ingredients: string[];
}

export interface PlanResponse {
  selection: Selection;
  plan: Plan;
  warnings?: string[];
  /** Discover recipes with ingredients the total leaves out. */
  notPriced?: NotPriced[];
}

export interface SwapOption {
  recipeId: string;
  name: string;
  costCents: number;
  budgetLeftCents: number;
  overBudget: boolean;
  caloriesPlanned: number;
  /** Household protein for the week, in grams. Missing from older API versions. */
  proteinPlanned?: number;
  macroError?: number | null;
  scoreDelta: number;
  isCurrent: boolean;
}

/** A recipe in a list, e.g. the Trending collection. */
export interface RecipeSummary {
  id: string;
  name: string;
  mealType: MealType;
  servings: number;
  servingSize: string | null;
  calories: number;
  prepMinutes: number;
  dietTags: DietTag[];
  isTrending: boolean;
  creatorHandle: string | null;
  /** "user" for recipes added in the app. */
  origin?: 'curated' | 'user';
}

export interface Recipe {
  id: string;
  name: string;
  mealType: MealType;
  servings: number;
  servingSize?: string;
  nutrition: { calories: number; proteinG: number; carbsG: number; fatG: number };
  prepMinutes: number;
  steps: string[];
  ingredients: Array<{ productId: string; name: string; quantity: number; display: string }>;
  creator: { handle: string; profileUrl: string; videoUrl: string } | null;
  isTrending: boolean;
  dietTags: DietTag[];
  origin?: 'curated' | 'user';
  /** An imported recipe's original page, where its steps are. */
  link?: { url: string; siteName: string } | null;
  /** True when calories were estimated from the ingredients. */
  nutritionEstimated?: boolean;
  /** Ingredient lines with no product at the store, so not on the shopping list. */
  unpricedIngredients?: string[];
}

/** What "Import from link" read from a recipe page: facts only, never the steps. */
export interface RecipeDraft {
  name: string;
  servings: number | null;
  ingredients: string[];
  totalMinutes: number | null;
  sourceUrl: string;
  siteName: string;
}

export interface RecipePreview {
  ingredients: Array<{
    line: string;
    name: string;
    product: { id: string; name: string } | null;
    quantity: number | null;
    skipped: boolean;
  }>;
  unpriced: string[];
  /** Estimated per serving; null when the estimate isn't available. */
  nutrition: { calories: number; proteinG: number; carbsG: number; fatG: number } | null;
  notCounted: string[];
  nutritionError: string | null;
}

export interface NewRecipe {
  locationId: string;
  name: string;
  mealType: MealType;
  servings: number;
  prepMinutes?: number;
  steps?: string[];
  ingredients: string[];
  /** Leave out to use the estimate. */
  nutrition?: { calories: number; proteinG?: number; carbsG?: number; fatG?: number };
  link?: { url: string; siteName: string } | null;
}

export interface PlanRequest {
  locationId: string;
  budgetCents: number;
  members: Member[];
  ownedStaples: string[];
  /** Products already at home this week; they cost nothing in the plan. */
  onHand?: string[];
  /**
   * Seeds the planner's search. The same request and seed give the same week; a new
   * seed finds a different combination that still fits the budget.
   */
  seed?: number;
  /** Recipes from the week being replaced; the new week leans away from them. */
  avoidRecipeIds?: string[];
}

/** A Spoonacular search result. Only these fields may be kept on the device. */
export interface DiscoverSummary {
  id: number;
  title: string;
  image: string | null;
}

/** A Spoonacular recipe, fetched live and never stored. */
export interface DiscoverRecipe extends DiscoverSummary {
  servings: number;
  readyInMinutes: number | null;
  caloriesPerServing: number | null;
  ingredients: string[];
  steps: string[];
  sourceName: string | null;
  sourceUrl: string | null;
  diets: string[];
}

/** What happened when the shopping list was sent to the Kroger cart. */
export interface CartResult {
  /** Products added. */
  added: number;
  /** Packages added across those products. */
  packages: number;
  skipped: Array<{ productId: string; name: string | null; reason: string }>;
  modality: 'PICKUP' | 'DELIVERY';
  cartUrl: string;
}
