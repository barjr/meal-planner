import { formatUnitPrice, parsePackageSize, pricePerUnit } from '../src/unitPrice';

describe('pricePerUnit', () => {
  it('prices weighed goods per ounce', () => {
    // A 1 lb bag at $1.99 is about 12.4 cents an ounce.
    expect(pricePerUnit(199, 453.59237, 'g')).toEqual({ cents: 12.4, per: 'oz' });
  });

  it('prices liquids per fluid ounce and counted goods per item', () => {
    expect(pricePerUnit(399, 3785.411784, 'ml')).toEqual({ cents: 3.1, per: 'fl oz' });
    expect(pricePerUnit(329, 12, 'each')).toEqual({ cents: 27.4, per: 'each' });
  });

  it('returns null without a price or a quantity', () => {
    expect(pricePerUnit(null, 100, 'g')).toBeNull();
    expect(pricePerUnit(100, 0, 'g')).toBeNull();
  });
});

describe('parsePackageSize', () => {
  it.each([
    ['16 oz', 453.59, 'g'],
    ['2.5 lb', 1133.98, 'g'],
    ['64 fl oz', 1892.71, 'ml'],
    ['1/2 gal', 1892.71, 'ml'],
    ['12 ct', 12, 'each'],
    ['32 OZ', 907.18, 'g'],
  ])('reads "%s"', (size, quantity, unit) => {
    const parsed = parsePackageSize(size)!;
    expect(parsed.unit).toBe(unit);
    expect(parsed.quantity).toBeCloseTo(quantity, 1);
  });

  it('returns null for sizes without a measurable unit', () => {
    expect(parsePackageSize('1 bunch')).toBeNull();
    expect(parsePackageSize('')).toBeNull();
  });
});

describe('formatUnitPrice', () => {
  it('shows dollars, or cents below a cent', () => {
    expect(formatUnitPrice({ cents: 12.4, per: 'oz' })).toBe('$0.12/oz');
    expect(formatUnitPrice({ cents: 0.4, per: 'oz' })).toBe('0.4¢/oz');
  });
});
