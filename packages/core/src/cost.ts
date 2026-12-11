import { STORE_SECTIONS } from './types';
import type { Cents, Product, ProductPrice, Recipe, StoreSection } from './types';
import { pricePerUnit, type UnitPrice } from './unitPrice';

/** Whole packages needed to cover `quantity`. You can't buy half an onion bag. */
export function packagesNeeded(quantity: number, packageSize: number): number {
  if (!(packageSize > 0)) throw new Error(`packageSize must be positive, got ${packageSize}`);
  if (quantity < 0) throw new Error(`quantity must be non-negative, got ${quantity}`);
  if (quantity === 0) return 0;
  // Small epsilon so 2 x 0.5 cups summed in floating point doesn't round up to an extra package.
  return Math.ceil(quantity / packageSize - 1e-9);
}

export interface PlannedRecipe {
  recipe: Pick<Recipe, 'id' | 'servings' | 'ingredients'>;
  /** Servings actually cooked (household size, possibly times leftovers). */
  servings: number;
}

export interface ShoppingListLine {
  productId: string;
  name: string;
  section: StoreSection;
  /** Total amount the plan uses, in the product's unit. */
  quantityUsed: number;
  packages: number;
  /** Price of one package. */
  unitPriceCents: Cents | null;
  /** Shelf-tag price per ounce, fluid ounce or item, for comparing sizes and brands. */
  pricePerUnit: UnitPrice | null;
  lineTotalCents: Cents | null;
  /** Fraction of purchased amount left over, 0..1. Useful for waste metrics. */
  leftoverFraction: number;
  isStaple: boolean;
  usedBy: string[];
}

export interface ShoppingList {
  lines: ShoppingListLine[];
  totalCents: Cents;
  /** Products with no price available; the total excludes them. */
  unpricedProductIds: string[];
}

/**
 * Aggregate ingredients across every planned recipe, scale to the servings cooked,
 * round up to whole packages and price them. Ingredients shared between recipes are
 * summed before rounding, which is what makes overlap cheaper. Staples are bought
 * exactly once, regardless of how much the plan uses.
 */
export function buildShoppingList(
  planned: readonly PlannedRecipe[],
  products: ReadonlyMap<string, Product>,
  prices: ReadonlyMap<string, Pick<ProductPrice, 'priceCents'>>,
): ShoppingList {
  const used = new Map<string, { quantity: number; usedBy: Set<string> }>();

  for (const { recipe, servings } of planned) {
    if (servings <= 0) continue;
    const scale = servings / recipe.servings;
    for (const ing of recipe.ingredients) {
      const entry = used.get(ing.productId) ?? { quantity: 0, usedBy: new Set<string>() };
      entry.quantity += ing.quantity * scale;
      entry.usedBy.add(recipe.id);
      used.set(ing.productId, entry);
    }
  }

  const lines: ShoppingListLine[] = [];
  const unpriced: string[] = [];
  let total = 0;

  for (const [productId, { quantity, usedBy }] of used) {
    const product = products.get(productId);
    if (!product) throw new Error(`Unknown product "${productId}"`);
    const packages = product.isStaple ? 1 : packagesNeeded(quantity, product.packageSize);
    const price = prices.get(productId);
    const lineTotal = price ? price.priceCents * packages : null;
    if (lineTotal === null) unpriced.push(productId);
    else total += lineTotal;
    const bought = packages * product.packageSize;
    lines.push({
      productId,
      name: product.name,
      section: product.section,
      quantityUsed: quantity,
      packages,
      unitPriceCents: price?.priceCents ?? null,
      pricePerUnit: pricePerUnit(price?.priceCents, product.packageSize, product.unit),
      lineTotalCents: lineTotal,
      leftoverFraction:
        product.isStaple || bought === 0 ? 0 : Math.max(0, (bought - quantity) / bought),
      isStaple: product.isStaple,
      usedBy: [...usedBy].sort(),
    });
  }

  lines.sort(
    (a, b) =>
      STORE_SECTIONS.indexOf(a.section) - STORE_SECTIONS.indexOf(b.section) ||
      a.name.localeCompare(b.name),
  );
  return { lines, totalCents: total, unpricedProductIds: unpriced.sort() };
}

/** Lines grouped by store section, in the order of STORE_SECTIONS (a typical store walk). */
export function groupBySection(
  lines: readonly ShoppingListLine[],
): Map<StoreSection, ShoppingListLine[]> {
  const groups = new Map<StoreSection, ShoppingListLine[]>();
  for (const line of lines) {
    const group = groups.get(line.section) ?? [];
    group.push(line);
    groups.set(line.section, group);
  }
  return groups;
}

export function dollarsToCents(dollars: number): Cents {
  return Math.round(dollars * 100);
}

export function formatCents(cents: Cents): string {
  const sign = cents < 0 ? '-' : '';
  return `${sign}$${(Math.abs(cents) / 100).toFixed(2)}`;
}
