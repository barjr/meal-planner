import { buildEntry } from '../scripts/map-products';
import { MockKrogerClient, sortByUnitPrice, type KrogerCatalogItem } from '../src/kroger';

const item = (id: string, pricePerUnit: KrogerCatalogItem['pricePerUnit']): KrogerCatalogItem => ({
  krogerProductId: id,
  description: id,
  brand: '',
  size: '',
  priceCents: pricePerUnit ? 100 : null,
  pricePerUnit,
});

describe('sortByUnitPrice', () => {
  it('puts the cheapest per unit first and unknown unit prices last', () => {
    const sorted = sortByUnitPrice([
      item('pricey', { cents: 30, per: 'oz' }),
      item('unknown', null),
      item('cheap', { cents: 12.5, per: 'oz' }),
      item('middle', { cents: 20, per: 'oz' }),
    ]);
    expect(sorted.map((i) => i.krogerProductId)).toEqual(['cheap', 'middle', 'pricey', 'unknown']);
  });

  it('only compares candidates in the unit most of them share', () => {
    const sorted = sortByUnitPrice([
      item('per-oz', { cents: 20, per: 'oz' }),
      item('per-item', { cents: 5, per: 'each' }),
      item('per-oz-cheap', { cents: 10, per: 'oz' }),
    ]);
    expect(sorted.map((i) => i.krogerProductId)).toEqual(['per-oz-cheap', 'per-oz', 'per-item']);
  });
});

describe('product mapping', () => {
  const product = { id: 'lentils-dry', name: 'Dry lentils', krogerProductId: 'old' };

  it('chooses the cheapest candidate by default and shows unit prices', () => {
    const entry = buildEntry(product, [
      item('brand', { cents: 18, per: 'oz' }),
      item('store-brand', { cents: 9.3, per: 'oz' }),
    ]);
    expect(entry.cheapest).toBe('store-brand');
    expect(entry.chosen).toBe('store-brand');
    expect(entry.candidates.map((c) => c.unitPrice)).toEqual(['$0.09/oz', '$0.18/oz']);
  });

  it('keeps the current mapping when no candidate has a unit price', () => {
    const entry = buildEntry(product, [item('a', null)]);
    expect(entry.cheapest).toBeNull();
    expect(entry.chosen).toBe('old');
  });

  it('gets prices from the mock client when a store is given', async () => {
    const kroger = new MockKrogerClient([
      {
        id: 'x',
        krogerProductId: null,
        name: 'Rolled oats',
        mockPriceCents: 299,
        packageSize: 510,
        unit: 'g',
      },
    ]);
    const [withStore] = await kroger.searchProducts('oats', 'MOCK-001');
    expect(withStore).toMatchObject({ priceCents: 299, pricePerUnit: { per: 'oz' } });
    const [noStore] = await kroger.searchProducts('oats');
    expect(noStore).toMatchObject({ priceCents: null, pricePerUnit: null });
  });
});
