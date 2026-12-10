import type { Product } from '@meal-planner/core';
import { KrogerApiError, type KrogerClient, type KrogerQuote } from '../src/kroger';
import { MockKrogerClient } from '../src/kroger/mockClient';
import { InMemoryPriceCache } from '../src/prices/priceCache';
import { PriceService, type ProductLookup } from '../src/prices/priceService';

function product(id: string, krogerProductId: string | null = `upc-${id}`): Product {
  return {
    id,
    name: id,
    krogerProductId,
    searchTerm: id,
    packageSize: 1,
    unit: 'each',
    section: 'produce',
    isStaple: false,
    contains: [],
  };
}

const catalog = [
  product('avocado'),
  product('lime'),
  product('lemon'),
  product('kale', null),
  product('spinach'),
];

const lookup: ProductLookup = {
  byIds: async (ids) => catalog.filter((p) => ids.includes(p.id)),
  substitutes: async (ids) =>
    new Map(
      (
        [
          ['lime', ['lemon']],
          ['kale', ['spinach']],
        ] as Array<[string, string[]]>
      ).filter(([id]) => ids.includes(id)),
    ),
};

/** Kroger stand-in with scripted quotes per key. */
class ScriptedKroger implements KrogerClient {
  calls: string[][] = [];
  fail = false;
  constructor(public quotes: Record<string, Partial<KrogerQuote>>) {}
  async findStores() {
    return [];
  }
  async searchProducts() {
    return [];
  }
  async getQuotes(ids: readonly string[]): Promise<KrogerQuote[]> {
    this.calls.push([...ids]);
    if (this.fail) throw new KrogerApiError('rate limited', 429);
    return ids.map((id) => ({
      krogerProductId: id,
      found: id in this.quotes,
      regularPriceCents: 100,
      promoPriceCents: null,
      stock: 'in-stock',
      ...this.quotes[id],
    }));
  }
}

function setup(quotes: Record<string, Partial<KrogerQuote>>, ttlHours = 24) {
  const kroger = new ScriptedKroger(quotes);
  let now = new Date('2026-12-01T12:00:00Z');
  const service = new PriceService({
    kroger,
    cache: new InMemoryPriceCache(),
    products: lookup,
    ttlHours,
    quoteKey: (p) => p.krogerProductId,
    now: () => now,
  });
  return {
    kroger,
    service,
    advanceHours: (h: number) => (now = new Date(now.getTime() + h * 3_600_000)),
  };
}

const allFound = {
  'upc-avocado': { regularPriceCents: 125 },
  'upc-lime': { regularPriceCents: 33 },
  'upc-lemon': { regularPriceCents: 69 },
  'upc-spinach': { regularPriceCents: 349 },
};

describe('PriceService', () => {
  it('prices available products and records when they were fetched', async () => {
    const { service } = setup(allFound);
    const [avocado] = await service.getPrices('L1', ['avocado']);
    expect(avocado).toMatchObject({ status: 'ok', stale: false, substituteProductId: null });
    expect(avocado!.price).toMatchObject({
      priceCents: 125,
      regularPriceCents: 125,
      fetchedAt: '2026-12-01T12:00:00.000Z',
    });
  });

  it('prefers the promo price but keeps the regular price', async () => {
    const { service } = setup({
      ...allFound,
      'upc-avocado': { regularPriceCents: 125, promoPriceCents: 99 },
    });
    const [avocado] = await service.getPrices('L1', ['avocado']);
    expect(avocado!.price).toMatchObject({ priceCents: 99, regularPriceCents: 125 });
  });

  it('serves repeat requests from the cache within the TTL', async () => {
    const { kroger, service, advanceHours } = setup(allFound);
    await service.getPrices('L1', ['avocado', 'lime']);
    advanceHours(23);
    await service.getPrices('L1', ['avocado', 'lime']);
    expect(kroger.calls).toHaveLength(1);
  });

  it('refreshes prices once the TTL has passed', async () => {
    const { kroger, service, advanceHours } = setup(allFound);
    await service.getPrices('L1', ['avocado']);
    advanceHours(25);
    const [avocado] = await service.getPrices('L1', ['avocado']);
    expect(kroger.calls).toHaveLength(2);
    expect(avocado!.price!.fetchedAt).toBe('2026-12-02T13:00:00.000Z');
  });

  it('caches per store', async () => {
    const { kroger, service } = setup(allFound);
    await service.getPrices('L1', ['avocado']);
    await service.getPrices('L2', ['avocado']);
    expect(kroger.calls).toHaveLength(2);
  });

  it('only fetches the products missing from the cache', async () => {
    const { kroger, service } = setup(allFound);
    await service.getPrices('L1', ['avocado']);
    await service.getPrices('L1', ['avocado', 'lime']);
    // Second call fetches lime and its substitute lemon, not avocado again.
    expect(kroger.calls[1]!.sort()).toEqual(['upc-lemon', 'upc-lime']);
  });

  it('substitutes an out-of-stock product', async () => {
    const { service } = setup({ ...allFound, 'upc-lime': { stock: 'out-of-stock' } });
    const [lime] = await service.getPrices('L1', ['lime']);
    expect(lime).toMatchObject({ status: 'substituted', substituteProductId: 'lemon' });
    expect(lime!.price!.priceCents).toBe(69);
  });

  it('substitutes a product the store does not carry', async () => {
    const { 'upc-lime': _drop, ...rest } = allFound;
    const { service } = setup(rest);
    const [lime] = await service.getPrices('L1', ['lime']);
    expect(lime!.status).toBe('substituted');
  });

  it('flags a product as unavailable when no substitute works', async () => {
    const { service } = setup({ ...allFound, 'upc-avocado': { stock: 'out-of-stock' } });
    const [avocado] = await service.getPrices('L1', ['avocado']);
    expect(avocado).toMatchObject({ status: 'unavailable', price: null });
  });

  it('treats a product with no price as unavailable', async () => {
    const { service } = setup({ ...allFound, 'upc-avocado': { regularPriceCents: null } });
    const [avocado] = await service.getPrices('L1', ['avocado']);
    expect(avocado!.status).toBe('unavailable');
  });

  it('falls back to a mapped substitute for an unmapped product', async () => {
    const { service } = setup(allFound);
    const [kale] = await service.getPrices('L1', ['kale']);
    expect(kale).toMatchObject({ status: 'substituted', substituteProductId: 'spinach' });
  });

  it('reports unmapped when neither the product nor a substitute has a Kroger id', async () => {
    const kroger = new ScriptedKroger(allFound);
    const service = new PriceService({
      kroger,
      cache: new InMemoryPriceCache(),
      products: lookup,
      ttlHours: 24,
      quoteKey: (p) => (p.id === 'kale' || p.id === 'spinach' ? null : p.krogerProductId),
    });
    const [kale] = await service.getPrices('L1', ['kale']);
    expect(kale!.status).toBe('unmapped');
  });

  it('uses stale cached prices when Kroger fails, and says so', async () => {
    const { kroger, service, advanceHours } = setup(allFound);
    await service.getPrices('L1', ['avocado']);
    advanceHours(30);
    kroger.fail = true;
    const [avocado] = await service.getPrices('L1', ['avocado']);
    expect(avocado).toMatchObject({ status: 'ok', stale: true });
    expect(avocado!.price!.fetchedAt).toBe('2026-12-01T12:00:00.000Z');
  });

  it('reports unavailable rather than crashing when Kroger fails with nothing cached', async () => {
    const { kroger, service } = setup(allFound);
    kroger.fail = true;
    const [avocado] = await service.getPrices('L1', ['avocado']);
    expect(avocado!.status).toBe('unavailable');
  });

  it('de-duplicates requested ids', async () => {
    const { service } = setup(allFound);
    expect(await service.getPrices('L1', ['avocado', 'avocado'])).toHaveLength(1);
  });

  it('throws for an unknown product id', async () => {
    const { service } = setup(allFound);
    await expect(service.getPrices('L1', ['dragonfruit'])).rejects.toThrow(/dragonfruit/);
  });
});

describe('MockKrogerClient', () => {
  const client = new MockKrogerClient([
    { id: 'avocado', krogerProductId: null, name: 'Hass avocado', mockPriceCents: 125 },
    { id: 'kale-chopped', krogerProductId: null, name: 'Chopped kale', mockPriceCents: 299 },
  ]);

  it('returns three stores for any ZIP', async () => {
    const stores = await client.findStores('90210');
    expect(stores).toHaveLength(3);
    expect(stores.every((s) => s.address.zipCode === '90210')).toBe(true);
  });

  it('simulates gaps at MOCK-002', async () => {
    const quotes = await client.getQuotes(['avocado', 'kale-chopped'], 'MOCK-002');
    expect(quotes[0]).toMatchObject({ found: true, stock: 'out-of-stock' });
    expect(quotes[1]).toMatchObject({ found: false });
  });

  it('prices MOCK-003 slightly higher', async () => {
    const [q] = await client.getQuotes(['avocado'], 'MOCK-003');
    expect(q!.regularPriceCents).toBe(135);
  });
});
