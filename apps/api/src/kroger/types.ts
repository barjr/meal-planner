import type { StockStatus, UnitPrice } from '@meal-planner/core';

export interface KrogerStore {
  locationId: string;
  name: string;
  chain: string;
  address: { line1: string; city: string; state: string; zipCode: string };
}

/** One product's price and stock at one store, as Kroger reports it. */
export interface KrogerQuote {
  krogerProductId: string;
  /** False when the store doesn't carry the product (no item returned). */
  found: boolean;
  regularPriceCents: number | null;
  promoPriceCents: number | null;
  stock: StockStatus;
}

export interface KrogerCatalogItem {
  krogerProductId: string;
  description: string;
  brand: string;
  size: string;
  /** Shelf price at the store searched (promo if any). Null without a store or price. */
  priceCents: number | null;
  /** Price per ounce, fluid ounce or item, read from `size`. Null if either is unknown. */
  pricePerUnit: UnitPrice | null;
}

/**
 * Cheapest first by price per unit. Candidates are only compared within the unit
 * most of them share (ounces vs items can't be compared), and anything without a
 * unit price goes last in its original order.
 */
export function sortByUnitPrice(items: readonly KrogerCatalogItem[]): KrogerCatalogItem[] {
  const counts = new Map<string, number>();
  for (const i of items) {
    if (i.pricePerUnit) counts.set(i.pricePerUnit.per, (counts.get(i.pricePerUnit.per) ?? 0) + 1);
  }
  const common = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  const rank = (i: KrogerCatalogItem) =>
    i.pricePerUnit && i.pricePerUnit.per === common ? i.pricePerUnit.cents : Infinity;
  return items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => rank(a.item) - rank(b.item) || a.index - b.index)
    .map((x) => x.item);
}

/**
 * The slice of the Kroger API the app needs. Live and mock implementations are
 * interchangeable, so the rest of the server never knows which one it's using.
 */
export interface KrogerClient {
  findStores(zipCode: string, limit?: number): Promise<KrogerStore[]>;
  getQuotes(krogerProductIds: readonly string[], locationId: string): Promise<KrogerQuote[]>;
  searchProducts(term: string, locationId?: string, limit?: number): Promise<KrogerCatalogItem[]>;
}

export class KrogerApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'KrogerApiError';
  }
}
