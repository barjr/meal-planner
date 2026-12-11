/**
 * Core domain types. Money is always integer cents to avoid floating-point drift
 * when summing many prices.
 */

export type Cents = number;

/** Base unit a product is measured in. Recipe quantities use the same unit as their product. */
export type Unit = 'g' | 'ml' | 'each';

export const MEAL_TYPES = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
export type MealType = (typeof MEAL_TYPES)[number];

export const STORE_SECTIONS = [
  'produce',
  'meat-seafood',
  'dairy-eggs',
  'bakery',
  'pantry',
  'canned-goods',
  'grains-pasta',
  'spices-oils',
  'frozen',
] as const;
export type StoreSection = (typeof STORE_SECTIONS)[number];

/**
 * Sections whose leftovers spoil within a week or two. A half-used bag of rice
 * carries over to next week; half a bag of spinach is waste.
 */
export const PERISHABLE_SECTIONS: readonly StoreSection[] = [
  'produce',
  'meat-seafood',
  'dairy-eggs',
  'bakery',
];

/** Things an ingredient can contain that matter for dietary restrictions. */
export const ALLERGENS = [
  'meat',
  'pork',
  'fish',
  'shellfish',
  'dairy',
  'egg',
  'gluten',
  'nuts',
] as const;
export type Allergen = (typeof ALLERGENS)[number];

export interface Product {
  /** Our stable slug, e.g. "spinach-baby-5oz". */
  id: string;
  name: string;
  /** Kroger productId (13-digit UPC). Null until mapped against the live API. */
  krogerProductId: string | null;
  /** Term used to find this product in the Kroger catalog when mapping. */
  searchTerm: string;
  packageSize: number;
  unit: Unit;
  section: StoreSection;
  /** Pantry staples (oil, salt, spices) are bought once per plan, not per recipe. */
  isStaple: boolean;
  contains: Allergen[];
}

export interface Nutrition {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

export interface RecipeIngredient {
  productId: string;
  /** Amount for the whole recipe (all `servings`), in the product's unit. */
  quantity: number;
  /** Human-friendly amount shown in the recipe, e.g. "1 cup". */
  display: string;
}

export interface CreatorCredit {
  handle: string;
  profileUrl: string;
  videoUrl: string;
}

export interface Recipe {
  id: string;
  name: string;
  mealType: MealType;
  servings: number;
  /** What one serving looks like in plain words, e.g. "1 1/2 cups" or "2 tacos". */
  servingSize?: string;
  /** Nutrition per single serving. */
  nutrition: Nutrition;
  prepMinutes: number;
  steps: string[];
  ingredients: RecipeIngredient[];
  creator: CreatorCredit | null;
  isTrending: boolean;
}

export type StockStatus = 'in-stock' | 'low' | 'out-of-stock' | 'unknown';

export interface ProductPrice {
  productId: string;
  /** Effective price (promo if present, otherwise regular). */
  priceCents: Cents;
  regularPriceCents: Cents;
  stock: StockStatus;
  /** ISO timestamp of when we last fetched this price from Kroger. */
  fetchedAt: string;
}
