import { pricePerUnit, type Unit } from '@meal-planner/core';
import type { KrogerCatalogItem, KrogerClient, KrogerQuote, KrogerStore } from './types';

export interface MockProduct {
  id: string;
  krogerProductId: string | null;
  name: string;
  mockPriceCents: number;
  packageSize?: number;
  unit?: Unit;
}

/**
 * Stand-in for the Kroger API used until credentials exist, in tests and in CI.
 * Every ZIP gets the same three fictional stores. Store MOCK-002 has a few gaps
 * so the substitute and out-of-stock paths can be seen in the app.
 */
export const MOCK_STORE_GAPS: Record<string, { outOfStock: string[]; notCarried: string[] }> = {
  'MOCK-002': { outOfStock: ['avocado', 'salmon-frozen'], notCarried: ['kale-chopped'] },
};

export class MockKrogerClient implements KrogerClient {
  private readonly byKey = new Map<string, MockProduct>();
  /** Every call, so tests can assert caching keeps traffic down. */
  readonly calls: Array<{ method: string; args: unknown[] }> = [];

  constructor(products: readonly MockProduct[]) {
    for (const p of products) {
      this.byKey.set(p.id, p);
      if (p.krogerProductId) this.byKey.set(p.krogerProductId, p);
    }
  }

  async findStores(zipCode: string, limit = 10): Promise<KrogerStore[]> {
    this.calls.push({ method: 'findStores', args: [zipCode, limit] });
    const stores: KrogerStore[] = [
      {
        locationId: 'MOCK-001',
        name: 'Kroger Marketplace (mock)',
        chain: 'KROGER',
        address: { line1: '100 Main St', city: 'Sampleton', state: 'OH', zipCode },
      },
      {
        locationId: 'MOCK-002',
        name: 'Kroger Downtown (mock)',
        chain: 'KROGER',
        address: { line1: '250 Market St', city: 'Sampleton', state: 'OH', zipCode },
      },
      {
        locationId: 'MOCK-003',
        name: 'Ralphs Eastside (mock)',
        chain: 'RALPHS',
        address: { line1: '9 Elm Ave', city: 'Sampleton', state: 'OH', zipCode },
      },
    ];
    return stores.slice(0, limit);
  }

  async getQuotes(ids: readonly string[], locationId: string): Promise<KrogerQuote[]> {
    this.calls.push({ method: 'getQuotes', args: [[...ids], locationId] });
    const gaps = MOCK_STORE_GAPS[locationId] ?? { outOfStock: [], notCarried: [] };
    // Prices vary a little by store so switching stores visibly changes totals.
    const storeFactor = locationId === 'MOCK-003' ? 1.08 : 1;
    return ids.map((key) => {
      const p = this.byKey.get(key);
      if (!p || gaps.notCarried.includes(p.id)) {
        return {
          krogerProductId: key,
          found: false,
          regularPriceCents: null,
          promoPriceCents: null,
          stock: 'unknown',
        };
      }
      return {
        krogerProductId: key,
        found: true,
        regularPriceCents: Math.round(p.mockPriceCents * storeFactor),
        promoPriceCents: null,
        stock: gaps.outOfStock.includes(p.id) ? 'out-of-stock' : 'in-stock',
      };
    });
  }

  async searchProducts(term: string, locationId?: string, limit = 5): Promise<KrogerCatalogItem[]> {
    this.calls.push({ method: 'searchProducts', args: [term, limit] });
    const needle = term.toLowerCase();
    return [...new Set(this.byKey.values())]
      .filter((p) => p.name.toLowerCase().includes(needle))
      .slice(0, limit)
      .map((p) => {
        const priceCents = locationId ? p.mockPriceCents : null;
        return {
          krogerProductId: p.krogerProductId ?? p.id,
          description: p.name,
          brand: 'Mock',
          size: p.packageSize && p.unit ? `${p.packageSize} ${p.unit}` : '',
          priceCents,
          pricePerUnit:
            p.packageSize && p.unit ? pricePerUnit(priceCents, p.packageSize, p.unit) : null,
        };
      });
  }
}
