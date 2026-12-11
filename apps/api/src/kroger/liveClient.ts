import { parsePackageSize, pricePerUnit, type StockStatus } from '@meal-planner/core';
import {
  KrogerApiError,
  type KrogerCatalogItem,
  type KrogerClient,
  type KrogerQuote,
  type KrogerStore,
} from './types';

/** Kroger accepts a comma-separated list of product ids; keep batches modest. */
export const PRODUCT_BATCH_SIZE = 50;

type FetchFn = typeof fetch;

interface Options {
  clientId: string;
  clientSecret: string;
  baseUrl?: string;
  fetchFn?: FetchFn;
  now?: () => number;
}

// Response shapes: only the fields we read. Kroger returns many more.
interface KrogerPrice {
  regular?: number;
  promo?: number;
}
interface KrogerItem {
  price?: KrogerPrice;
  size?: string;
  inventory?: { stockLevel?: 'HIGH' | 'LOW' | 'TEMPORARILY_OUT_OF_STOCK' };
}
interface KrogerProduct {
  productId: string;
  description?: string;
  brand?: string;
  items?: KrogerItem[];
}
interface KrogerLocation {
  locationId: string;
  name?: string;
  chain?: string;
  address?: { addressLine1?: string; city?: string; state?: string; zipCode?: string };
}

/**
 * Talks to the real Kroger public API using the OAuth2 client-credentials flow.
 * The client secret only ever lives on the server; the mobile app talks to our API.
 */
export class LiveKrogerClient implements KrogerClient {
  private token: { value: string; expiresAt: number } | null = null;
  private readonly baseUrl: string;
  private readonly fetchFn: FetchFn;
  private readonly now: () => number;

  constructor(private readonly opts: Options) {
    this.baseUrl = (opts.baseUrl ?? 'https://api.kroger.com/v1').replace(/\/$/, '');
    this.fetchFn = opts.fetchFn ?? fetch;
    this.now = opts.now ?? Date.now;
  }

  async findStores(zipCode: string, limit = 10): Promise<KrogerStore[]> {
    const body = await this.get<{ data: KrogerLocation[] }>('/locations', {
      'filter.zipCode.near': zipCode,
      'filter.limit': String(limit),
    });
    return body.data.map((l) => ({
      locationId: l.locationId,
      name: l.name ?? 'Kroger',
      chain: l.chain ?? 'KROGER',
      address: {
        line1: l.address?.addressLine1 ?? '',
        city: l.address?.city ?? '',
        state: l.address?.state ?? '',
        zipCode: l.address?.zipCode ?? '',
      },
    }));
  }

  async getQuotes(krogerProductIds: readonly string[], locationId: string): Promise<KrogerQuote[]> {
    const unique = [...new Set(krogerProductIds)];
    const quotes: KrogerQuote[] = [];
    for (let i = 0; i < unique.length; i += PRODUCT_BATCH_SIZE) {
      const batch = unique.slice(i, i + PRODUCT_BATCH_SIZE);
      const body = await this.get<{ data: KrogerProduct[] }>('/products', {
        'filter.productId': batch.join(','),
        'filter.locationId': locationId,
        'filter.limit': String(batch.length),
      });
      const byId = new Map(body.data.map((p) => [p.productId, p]));
      for (const id of batch) quotes.push(toQuote(id, byId.get(id)));
    }
    return quotes;
  }

  async searchProducts(term: string, locationId?: string, limit = 5): Promise<KrogerCatalogItem[]> {
    const params: Record<string, string> = { 'filter.term': term, 'filter.limit': String(limit) };
    if (locationId) params['filter.locationId'] = locationId;
    const body = await this.get<{ data: KrogerProduct[] }>('/products', params);
    return body.data.map((p) => {
      const item = p.items?.[0];
      const size = item?.size ?? '';
      const dollars = item?.price?.promo || item?.price?.regular;
      const priceCents = dollars ? Math.round(dollars * 100) : null;
      const parsed = parsePackageSize(size);
      return {
        krogerProductId: p.productId,
        description: p.description ?? '',
        brand: p.brand ?? '',
        size,
        priceCents,
        pricePerUnit: parsed ? pricePerUnit(priceCents, parsed.quantity, parsed.unit) : null,
      };
    });
  }

  private async get<T>(path: string, params: Record<string, string>, retried = false): Promise<T> {
    const url = `${this.baseUrl}${path}?${new URLSearchParams(params).toString()}`;
    const res = await this.fetchFn(url, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${await this.accessToken()}` },
    });
    if (res.status === 401 && !retried) {
      // Token revoked or clock skew: fetch a fresh one and retry once.
      this.token = null;
      return this.get<T>(path, params, true);
    }
    if (!res.ok) {
      throw new KrogerApiError(`Kroger ${path} failed with HTTP ${res.status}`, res.status);
    }
    return (await res.json()) as T;
  }

  private async accessToken(): Promise<string> {
    // Refresh a minute early so a token never expires mid-request.
    if (this.token && this.token.expiresAt - 60_000 > this.now()) return this.token.value;
    const basic = Buffer.from(`${this.opts.clientId}:${this.opts.clientSecret}`).toString('base64');
    const res = await this.fetchFn(`${this.baseUrl}/connect/oauth2/token`, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({ grant_type: 'client_credentials', scope: 'product.compact' }),
    });
    if (!res.ok) throw new KrogerApiError(`Kroger auth failed with HTTP ${res.status}`, res.status);
    const body = (await res.json()) as { access_token: string; expires_in: number };
    this.token = { value: body.access_token, expiresAt: this.now() + body.expires_in * 1000 };
    return body.access_token;
  }
}

function toCents(dollars: number | undefined): number | null {
  return typeof dollars === 'number' && dollars > 0 ? Math.round(dollars * 100) : null;
}

function toStock(item: KrogerItem): StockStatus {
  switch (item.inventory?.stockLevel) {
    case 'HIGH':
      return 'in-stock';
    case 'LOW':
      return 'low';
    case 'TEMPORARILY_OUT_OF_STOCK':
      return 'out-of-stock';
    default:
      return 'unknown';
  }
}

export function toQuote(krogerProductId: string, product: KrogerProduct | undefined): KrogerQuote {
  const item = product?.items?.[0];
  if (!item) {
    return {
      krogerProductId,
      found: false,
      regularPriceCents: null,
      promoPriceCents: null,
      stock: 'unknown',
    };
  }
  return {
    krogerProductId,
    found: true,
    regularPriceCents: toCents(item.price?.regular),
    promoPriceCents: toCents(item.price?.promo),
    stock: toStock(item),
  };
}
