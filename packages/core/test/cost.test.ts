import {
  buildShoppingList,
  dollarsToCents,
  formatCents,
  groupBySection,
  packagesNeeded,
} from '../src/cost';
import type { Product } from '../src/types';
import { pricePerUnit } from '../src/unitPrice';

function product(p: Partial<Product> & Pick<Product, 'id' | 'packageSize'>): Product {
  return {
    name: p.id,
    krogerProductId: null,
    searchTerm: p.id,
    unit: 'g',
    section: 'pantry',
    isStaple: false,
    contains: [],
    ...p,
  };
}

const products = new Map<string, Product>(
  [
    product({ id: 'spinach', packageSize: 142, section: 'produce' }),
    product({ id: 'onions', packageSize: 6, unit: 'each', section: 'produce' }),
    product({ id: 'rice', packageSize: 907, section: 'grains-pasta' }),
    product({
      id: 'olive-oil',
      packageSize: 500,
      unit: 'ml',
      section: 'spices-oils',
      isStaple: true,
    }),
    product({ id: 'chicken', packageSize: 680, section: 'meat-seafood' }),
  ].map((p) => [p.id, p]),
);

const prices = new Map([
  ['spinach', { priceCents: 299 }],
  ['onions', { priceCents: 349 }],
  ['rice', { priceCents: 199 }],
  ['olive-oil', { priceCents: 799 }],
  // chicken deliberately unpriced
]);

const ing = (productId: string, quantity: number) => ({ productId, quantity, display: '' });

describe('packagesNeeded', () => {
  it.each([
    [0, 100, 0],
    [1, 100, 1],
    [100, 100, 1],
    [100.0001, 100, 2],
    [250, 100, 3],
  ])('needs %p of size %p -> %p packages', (q, size, expected) => {
    expect(packagesNeeded(q, size)).toBe(expected);
  });

  it('does not buy an extra package because of floating-point error', () => {
    expect(packagesNeeded(0.1 + 0.2, 0.3)).toBe(1);
  });

  it('rejects invalid input', () => {
    expect(() => packagesNeeded(1, 0)).toThrow();
    expect(() => packagesNeeded(-1, 10)).toThrow();
  });
});

describe('buildShoppingList', () => {
  const saladA = {
    id: 'salad-a',
    servings: 2,
    ingredients: [ing('spinach', 80), ing('olive-oil', 15)],
  };
  const saladB = {
    id: 'salad-b',
    servings: 2,
    ingredients: [ing('spinach', 60), ing('olive-oil', 15)],
  };

  it('shares one bag of spinach across two recipes', () => {
    const list = buildShoppingList(
      [
        { recipe: saladA, servings: 2 },
        { recipe: saladB, servings: 2 },
      ],
      products,
      prices,
    );
    const spinach = list.lines.find((l) => l.productId === 'spinach')!;
    expect(spinach.quantityUsed).toBe(140);
    expect(spinach.packages).toBe(1);
    expect(spinach.usedBy).toEqual(['salad-a', 'salad-b']);
    expect(list.totalCents).toBe(299 + 799);
  });

  it('scales quantities to the servings cooked before rounding to packages', () => {
    const list = buildShoppingList([{ recipe: saladA, servings: 4 }], products, prices);
    const spinach = list.lines.find((l) => l.productId === 'spinach')!;
    expect(spinach.quantityUsed).toBe(160);
    expect(spinach.packages).toBe(2);
  });

  it('gives each line a shelf-tag price per unit', () => {
    const list = buildShoppingList([{ recipe: saladA, servings: 4 }], products, prices);
    const spinach = list.lines.find((l) => l.productId === 'spinach')!;
    const product = products.get('spinach')!;
    expect(spinach.pricePerUnit).not.toBeNull();
    expect(spinach.pricePerUnit).toEqual(
      pricePerUnit(spinach.unitPriceCents, product.packageSize, product.unit),
    );
  });

  it('buys each pantry staple once no matter how much is used', () => {
    const oily = { id: 'oily', servings: 1, ingredients: [ing('olive-oil', 400)] };
    const list = buildShoppingList(
      [
        { recipe: oily, servings: 1 },
        { recipe: saladA, servings: 8 },
      ],
      products,
      prices,
    );
    const oil = list.lines.find((l) => l.productId === 'olive-oil')!;
    expect(oil.packages).toBe(1);
    expect(oil.isStaple).toBe(true);
    expect(oil.leftoverFraction).toBe(0);
  });

  it('rounds count-based items up to whole bags', () => {
    const soup = { id: 'soup', servings: 4, ingredients: [ing('onions', 2)] };
    const list = buildShoppingList([{ recipe: soup, servings: 14 }], products, prices);
    const onions = list.lines.find((l) => l.productId === 'onions')!;
    expect(onions.quantityUsed).toBe(7);
    expect(onions.packages).toBe(2);
    expect(onions.lineTotalCents).toBe(698);
    expect(onions.leftoverFraction).toBeCloseTo(5 / 12);
  });

  it('reports unpriced products and leaves them out of the total', () => {
    const dinner = {
      id: 'dinner',
      servings: 4,
      ingredients: [ing('chicken', 500), ing('rice', 300)],
    };
    const list = buildShoppingList([{ recipe: dinner, servings: 4 }], products, prices);
    expect(list.unpricedProductIds).toEqual(['chicken']);
    expect(list.totalCents).toBe(199);
    expect(list.lines.find((l) => l.productId === 'chicken')!.lineTotalCents).toBeNull();
  });

  it('ignores recipes planned with zero servings', () => {
    const list = buildShoppingList([{ recipe: saladA, servings: 0 }], products, prices);
    expect(list.lines).toEqual([]);
    expect(list.totalCents).toBe(0);
  });

  it('throws on an ingredient with no product', () => {
    const bad = { id: 'bad', servings: 1, ingredients: [ing('unicorn', 1)] };
    expect(() => buildShoppingList([{ recipe: bad, servings: 1 }], products, prices)).toThrow(
      /unicorn/,
    );
  });

  it('orders lines by store walk and groups them by section', () => {
    const dinner = {
      id: 'dinner',
      servings: 2,
      ingredients: [
        ing('rice', 100),
        ing('olive-oil', 10),
        ing('chicken', 300),
        ing('spinach', 50),
      ],
    };
    const list = buildShoppingList([{ recipe: dinner, servings: 2 }], products, prices);
    expect(list.lines.map((l) => l.section)).toEqual([
      'produce',
      'meat-seafood',
      'grains-pasta',
      'spices-oils',
    ]);
    expect([...groupBySection(list.lines).keys()]).toEqual([
      'produce',
      'meat-seafood',
      'grains-pasta',
      'spices-oils',
    ]);
  });
});

describe('money helpers', () => {
  it('converts dollars to integer cents', () => {
    expect(dollarsToCents(120)).toBe(12000);
    expect(dollarsToCents(2.675)).toBe(268);
  });

  it('formats cents', () => {
    expect(formatCents(12000)).toBe('$120.00');
    expect(formatCents(5)).toBe('$0.05');
    expect(formatCents(-250)).toBe('-$2.50');
  });
});
