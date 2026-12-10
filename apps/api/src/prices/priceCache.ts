import type { StockStatus } from '@meal-planner/core';
import type { Pool } from 'pg';
import type { KrogerQuote } from '../kroger';

export interface CachedQuote extends KrogerQuote {
  fetchedAt: Date;
}

/** Storage for fetched prices. An interface so the price service can be unit tested in memory. */
export interface PriceCache {
  get(keys: readonly string[], locationId: string): Promise<Map<string, CachedQuote>>;
  put(quotes: readonly KrogerQuote[], locationId: string, fetchedAt: Date): Promise<void>;
}

export class PgPriceCache implements PriceCache {
  constructor(private readonly pool: Pool) {}

  async get(keys: readonly string[], locationId: string): Promise<Map<string, CachedQuote>> {
    const { rows } = await this.pool.query<{
      kroger_product_id: string;
      regular_price_cents: number | null;
      promo_price_cents: number | null;
      stock: StockStatus;
      found: boolean;
      fetched_at: Date;
    }>(`SELECT * FROM price_cache WHERE location_id = $1 AND kroger_product_id = ANY($2)`, [
      locationId,
      keys,
    ]);
    return new Map(
      rows.map((r) => [
        r.kroger_product_id,
        {
          krogerProductId: r.kroger_product_id,
          found: r.found,
          regularPriceCents: r.regular_price_cents,
          promoPriceCents: r.promo_price_cents,
          stock: r.stock,
          fetchedAt: r.fetched_at,
        },
      ]),
    );
  }

  async put(quotes: readonly KrogerQuote[], locationId: string, fetchedAt: Date): Promise<void> {
    if (quotes.length === 0) return;
    await this.pool.query(
      `INSERT INTO price_cache
         (kroger_product_id, location_id, regular_price_cents, promo_price_cents, stock, found, fetched_at)
       SELECT * FROM unnest($1::text[], $2::text[], $3::int[], $4::int[], $5::text[], $6::bool[], $7::timestamptz[])
       ON CONFLICT (kroger_product_id, location_id) DO UPDATE SET
         regular_price_cents = EXCLUDED.regular_price_cents,
         promo_price_cents   = EXCLUDED.promo_price_cents,
         stock               = EXCLUDED.stock,
         found               = EXCLUDED.found,
         fetched_at          = EXCLUDED.fetched_at`,
      [
        quotes.map((q) => q.krogerProductId),
        quotes.map(() => locationId),
        quotes.map((q) => q.regularPriceCents),
        quotes.map((q) => q.promoPriceCents),
        quotes.map((q) => q.stock),
        quotes.map((q) => q.found),
        quotes.map(() => fetchedAt),
      ],
    );
  }
}

export class InMemoryPriceCache implements PriceCache {
  private readonly store = new Map<string, CachedQuote>();

  async get(keys: readonly string[], locationId: string): Promise<Map<string, CachedQuote>> {
    const out = new Map<string, CachedQuote>();
    for (const k of keys) {
      const hit = this.store.get(`${locationId}|${k}`);
      if (hit) out.set(k, hit);
    }
    return out;
  }

  async put(quotes: readonly KrogerQuote[], locationId: string, fetchedAt: Date): Promise<void> {
    for (const q of quotes)
      this.store.set(`${locationId}|${q.krogerProductId}`, { ...q, fetchedAt });
  }
}
