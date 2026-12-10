import type { Allergen, Product, Recipe } from './types';

export const DIET_TAGS = [
  'vegetarian',
  'vegan',
  'gluten-free',
  'dairy-free',
  'nut-free',
  'pork-free',
  'shellfish-free',
] as const;
export type DietTag = (typeof DIET_TAGS)[number];

/** Which allergens each diet rules out. Single source of truth for dietary filtering. */
export const DIET_EXCLUDES: Record<DietTag, readonly Allergen[]> = {
  vegetarian: ['meat', 'pork', 'fish', 'shellfish'],
  vegan: ['meat', 'pork', 'fish', 'shellfish', 'dairy', 'egg'],
  'gluten-free': ['gluten'],
  'dairy-free': ['dairy'],
  'nut-free': ['nuts'],
  'pork-free': ['pork'],
  'shellfish-free': ['shellfish'],
};

export function isDietTag(value: string): value is DietTag {
  return (DIET_TAGS as readonly string[]).includes(value);
}

/** Every allergen found in any of the recipe's ingredients. */
export function recipeAllergens(
  recipe: Pick<Recipe, 'ingredients'>,
  products: ReadonlyMap<string, Pick<Product, 'contains'>>,
): Set<Allergen> {
  const found = new Set<Allergen>();
  for (const ing of recipe.ingredients) {
    const product = products.get(ing.productId);
    if (!product) throw new Error(`Unknown product "${ing.productId}"`);
    product.contains.forEach((a) => found.add(a));
  }
  return found;
}

/** Diet tags a recipe satisfies, derived from its ingredients rather than hand-labelled. */
export function recipeDietTags(
  recipe: Pick<Recipe, 'ingredients'>,
  products: ReadonlyMap<string, Pick<Product, 'contains'>>,
): DietTag[] {
  const allergens = recipeAllergens(recipe, products);
  return DIET_TAGS.filter((tag) => DIET_EXCLUDES[tag].every((a) => !allergens.has(a)));
}

/**
 * True when a recipe suits every restriction in the household. Shared meals must
 * work for everyone, so the restrictions of all members are combined.
 */
export function suitsHousehold(
  recipe: Pick<Recipe, 'ingredients'>,
  products: ReadonlyMap<string, Pick<Product, 'contains'>>,
  restrictions: readonly DietTag[],
): boolean {
  if (restrictions.length === 0) return true;
  const allergens = recipeAllergens(recipe, products);
  return restrictions.every((tag) => DIET_EXCLUDES[tag].every((a) => !allergens.has(a)));
}
