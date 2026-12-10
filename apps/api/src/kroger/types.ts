import type { StockStatus } from '@meal-planner/core';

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
