import type { Product, RecipeIngredient } from '@meal-planner/core';
import { matchProduct, quantityIn, type KrogerProductFinder } from '../discover/plannerRecipes';
import {
  estimateGrams,
  gramsEach,
  isMeasuredUnit,
  PACKAGE_UNITS,
  parseIngredientLine,
  toMatchable,
  type ParsedIngredient,
} from './ingredientLine';

/**
 * Turns a user's ingredient lines into planner ingredients: each line is read, then
 * matched to a product the same way Discover recipes are (one of our own priced
 * products first, then the cheapest fitting product from a live Kroger search at the
 * user's store). Two lines for the same product ("1 onion" and "1/2 onion, to
 * garnish") become one ingredient, since a recipe uses each product once.
 */

const SKIP = /^(water|ice|hot water|cold water|warm water|ice cubes|ice water|cooking spray)$/;

/**
 * How much of a product a parsed line uses, in the product's unit. Builds on the
 * Discover converter but fixes the cases typed recipes hit most: "2 cans" of a product
 * sold by weight is two packages, and "3 tbsp cilantro" of a product sold by the
 * bunch is one bunch, not three.
 */
export function quantityFor(
  parsed: ParsedIngredient,
  product: Pick<Product, 'unit' | 'packageSize'>,
): number {
  const count = parsed.amount > 0 ? parsed.amount : 1;
  if (PACKAGE_UNITS.has(parsed.unit)) {
    return product.unit === 'each' ? Math.ceil(count) : count * product.packageSize;
  }
  if (product.unit === 'each' && isMeasuredUnit(parsed.unit)) {
    const grams = estimateGrams(parsed);
    const each = gramsEach(parsed.name);
    return grams !== null && each !== null ? Math.max(1, Math.ceil(grams / each)) : 1;
  }
  return quantityIn(toMatchable(parsed), product);
}

export interface IngredientMatch {
  line: string;
  parsed: ParsedIngredient;
  /** The product it will be bought as, or null when nothing at the store fits. */
  product: Pick<Product, 'id' | 'name' | 'packageSize' | 'unit'> | null;
  /** Amount for the whole recipe, in the product's unit. */
  quantity: number | null;
  /** Water and the like need no buying. */
  skipped: boolean;
}

export interface BuiltIngredients {
  matches: IngredientMatch[];
  /** Ready for recipe_ingredients. */
  ingredients: RecipeIngredient[];
  /** Products found by live Kroger search, to be saved before the recipe. */
  newProducts: Product[];
  /** Lines that will not be on the shopping list. */
  unpriced: string[];
}

export async function buildIngredients(
  lines: readonly string[],
  deps: {
    /** Our own products that have a price at the store. */
    priced: readonly Product[];
    finder: Pick<KrogerProductFinder, 'find'>;
    locationId: string;
  },
): Promise<BuiltIngredients> {
  const matches: IngredientMatch[] = [];
  const newProducts = new Map<string, Product>();
  const byProduct = new Map<string, RecipeIngredient>();
  const unpriced: string[] = [];

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    const parsed = parseIngredientLine(line);
    if (parsed.name && SKIP.test(parsed.name)) {
      matches.push({ line, parsed, product: null, quantity: null, skipped: true });
      continue;
    }
    if (!parsed.name) {
      // Couldn't tell what to buy; say so rather than quietly leaving it out.
      matches.push({ line, parsed, product: null, quantity: null, skipped: false });
      unpriced.push(line);
      continue;
    }
    const want = toMatchable(parsed);
    let product: Product | null = matchProduct(parsed.name, deps.priced);
    if (!product) {
      const found = await deps.finder.find(want, deps.locationId);
      if (found) {
        product = found.product;
        newProducts.set(product.id, product);
      }
    }
    if (!product) {
      matches.push({ line, parsed, product: null, quantity: null, skipped: false });
      unpriced.push(line);
      continue;
    }
    const quantity = Math.max(0.01, Math.round(quantityFor(parsed, product) * 100) / 100);
    matches.push({
      line,
      parsed,
      product: {
        id: product.id,
        name: product.name,
        packageSize: product.packageSize,
        unit: product.unit,
      },
      quantity,
      skipped: false,
    });
    const existing = byProduct.get(product.id);
    if (existing) {
      existing.quantity = Math.round((existing.quantity + quantity) * 100) / 100;
      existing.display = `${existing.display}; ${line}`.slice(0, 300);
    } else {
      byProduct.set(product.id, { productId: product.id, quantity, display: line.slice(0, 300) });
    }
  }

  return {
    matches,
    ingredients: [...byProduct.values()],
    newProducts: [...newProducts.values()],
    unpriced,
  };
}
