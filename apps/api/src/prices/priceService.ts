import type { Product, ProductPrice } from '@meal-planner/core';
import type { KrogerClient } from '../kroger';
import type { CachedQuote, PriceCache } from './priceCache';

export type PriceStatus =
  /** Priced and available. */
  | 'ok'
  /** Unavailable, but a substitute product is priced and available. */
  | 'substituted'
  /** Not carried, out of stock, or unpriced, and no substitute works. Flag the recipe. */
  | 'unavailable'
  /** No Kroger product id yet (live mode only); run the mapping script. */
  | 'unmapped';

export interface PriceResult {
  productId: string;
  status: PriceStatus;
  /** Price for the product itself, or for the substitute when status is 'substituted'. */
  price: ProductPrice | null;
  substituteProductId: string | null;
  /** True when Kroger couldn't be reached and an older cached price was used instead. */
  stale: boolean;
}

export interface ProductLookup {
  byIds(ids: readonly string[]): Promise<Product[]>;
  substitutes(ids: readonly string[]): Promise<Map<string, string[]>>;
}

interface Options {
  kroger: KrogerClient;
  cache: PriceCache;
  products: ProductLookup;
  ttlHours: number;
  /**
   * How a product is identified when asking Kroger. Live mode uses the mapped
   * Kroger productId; mock mode falls back to our own id.
   */
  quoteKey: (p: Product) => string | null;
  now?: () => Date;
  log?: (msg: string) => void;
}

/**
 * Prices for our products at one store. Reads through a cache so each product is
 * fetched from Kroger at most once per TTL (a day by default) per store, which keeps
 * a single user far below Kroger's daily call limits.
 */
export class PriceService {
  private readonly now: () => Date;

  constructor(private readonly opts: Options) {
    this.now = opts.now ?? (() => new Date());
  }

  async getPrices(locationId: string, productIds: readonly string[]): Promise<PriceResult[]> {
    const ids = [...new Set(productIds)];
    const subs = await this.opts.products.substitutes(ids);
    const allIds = [...new Set([...ids, ...[...subs.values()].flat()])];
    const products = new Map((await this.opts.products.byIds(allIds)).map((p) => [p.id, p]));

    const keyOf = new Map<string, string>();
    for (const p of products.values()) {
      const key = this.opts.quoteKey(p);
      if (key) keyOf.set(p.id, key);
    }
    const quotes = await this.quotes([...new Set(keyOf.values())], locationId);

    const priceOf = (id: string): { price: ProductPrice; stale: boolean } | null => {
      const key = keyOf.get(id);
      const q = key ? quotes.get(key) : undefined;
      if (!q || !q.found || q.stock === 'out-of-stock') return null;
      const effective = q.promoPriceCents ?? q.regularPriceCents;
      if (effective === null || q.regularPriceCents === null) return null;
      return {
        price: {
          productId: id,
          priceCents: effective,
          regularPriceCents: q.regularPriceCents,
          stock: q.stock,
          fetchedAt: q.fetchedAt.toISOString(),
        },
        stale: q.stale,
      };
    };

    return ids.map((id): PriceResult => {
      const product = products.get(id);
      if (!product) throw new Error(`Unknown product "${id}"`);
      if (!keyOf.has(id) && !(subs.get(id) ?? []).some((s) => keyOf.has(s))) {
        return {
          productId: id,
          status: 'unmapped',
          price: null,
          substituteProductId: null,
          stale: false,
        };
      }
      const own = priceOf(id);
      if (own) return { productId: id, status: 'ok', ...own, substituteProductId: null };
      for (const subId of subs.get(id) ?? []) {
        const sub = priceOf(subId);
        if (sub)
          return { productId: id, status: 'substituted', ...sub, substituteProductId: subId };
      }
      return {
        productId: id,
        status: 'unavailable',
        price: null,
        substituteProductId: null,
        stale: false,
      };
    });
  }

  private async quotes(
    keys: string[],
    locationId: string,
  ): Promise<Map<string, CachedQuote & { stale: boolean }>> {
    const now = this.now();
    const cutoff = now.getTime() - this.opts.ttlHours * 3_600_000;
    const cached = await this.opts.cache.get(keys, locationId);
    const result = new Map<string, CachedQuote & { stale: boolean }>();
    const missing: string[] = [];

    for (const key of keys) {
      const hit = cached.get(key);
      if (hit && hit.fetchedAt.getTime() >= cutoff) result.set(key, { ...hit, stale: false });
      else missing.push(key);
    }
    if (missing.length === 0) return result;

    try {
      const fresh = await this.opts.kroger.getQuotes(missing, locationId);
      await this.opts.cache.put(fresh, locationId, now);
      for (const q of fresh) result.set(q.krogerProductId, { ...q, fetchedAt: now, stale: false });
    } catch (err) {
      // Kroger is down or we're rate limited: fall back to whatever we had, marked stale.
      this.opts.log?.(`Price refresh failed for ${locationId}: ${(err as Error).message}`);
      for (const key of missing) {
        const hit = cached.get(key);
        if (hit) result.set(key, { ...hit, stale: true });
      }
    }
    return result;
  }
}
