import type { Product, Recipe } from '@meal-planner/core';
import type { PriceResult, PriceService } from '../prices/priceService';
import type { RecipeSource } from '../recipes/recipeSource';

export interface StoreCatalog {
  recipes: Recipe[];
  products: Map<string, Product>;
  /** Effective price per package, keyed by the product actually bought. */
  prices: Map<string, number>;
  priceResults: PriceResult[];
  /** Oldest price used, so the app can say "prices as of ...". */
  pricesAsOf: string | null;
  stale: boolean;
}

/**
 * Gathers what the planner needs for one store: every recipe, with any unavailable
 * ingredient replaced by its priced substitute, plus prices for all products.
 * Ingredients with no price and no substitute are left unpriced, and the planner
 * excludes those recipes.
 */
export async function loadStoreCatalog(
  deps: {
    recipes: RecipeSource;
    prices: PriceService;
    products: { byIds(ids: readonly string[]): Promise<Product[]> };
  },
  locationId: string,
): Promise<StoreCatalog> {
  const all = await deps.recipes.getAll();
  const productIds = [...new Set(all.flatMap((r) => r.ingredients.map((i) => i.productId)))];
  const priceResults = await deps.prices.getPrices(locationId, productIds);

  const substituteFor = new Map<string, string>();
  const prices = new Map<string, number>();
  for (const r of priceResults) {
    if (!r.price) continue;
    const bought = r.substituteProductId ?? r.productId;
    prices.set(bought, r.price.priceCents);
    if (r.substituteProductId) substituteFor.set(r.productId, r.substituteProductId);
  }

  const recipes: Recipe[] = all.map(({ dietTags: _tags, ...recipe }) => ({
    ...recipe,
    ingredients: recipe.ingredients.map((i) => {
      const sub = substituteFor.get(i.productId);
      return sub ? { ...i, productId: sub } : i;
    }),
  }));
  const usedIds = [...new Set([...productIds, ...substituteFor.values()])];
  const products = new Map((await deps.products.byIds(usedIds)).map((p) => [p.id, p]));
  const fetched = priceResults.flatMap((r) => (r.price ? [r.price.fetchedAt] : [])).sort();

  return {
    recipes,
    products,
    prices,
    priceResults,
    pricesAsOf: fetched[0] ?? null,
    stale: priceResults.some((r) => r.stale),
  };
}
