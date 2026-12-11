import type { Cents, Unit } from './types';

/** Shoppers compare by ounce, fluid ounce or item, as on US shelf tags. */
export type PriceUnit = 'oz' | 'fl oz' | 'each';

export interface UnitPrice {
  /** Cents per `per`, to one decimal place (e.g. 18.7 cents per oz). */
  cents: number;
  per: PriceUnit;
}

const GRAMS_PER_OZ = 28.349523125;
const ML_PER_FL_OZ = 29.5735295625;

/**
 * Price per ounce, fluid ounce or item for a package of `quantity` in our units
 * (grams, millilitres or items). Null when there is no price or no quantity.
 */
export function pricePerUnit(
  priceCents: Cents | null | undefined,
  quantity: number,
  unit: Unit,
): UnitPrice | null {
  if (priceCents == null || !(quantity > 0)) return null;
  const [amount, per]: [number, PriceUnit] =
    unit === 'g'
      ? [quantity / GRAMS_PER_OZ, 'oz']
      : unit === 'ml'
        ? [quantity / ML_PER_FL_OZ, 'fl oz']
        : [quantity, 'each'];
  return { cents: Math.round((priceCents / amount) * 10) / 10, per };
}

const SIZE_UNITS: Record<string, [Unit, number]> = {
  oz: ['g', GRAMS_PER_OZ],
  ounce: ['g', GRAMS_PER_OZ],
  lb: ['g', 453.59237],
  lbs: ['g', 453.59237],
  pound: ['g', 453.59237],
  g: ['g', 1],
  kg: ['g', 1000],
  'fl oz': ['ml', ML_PER_FL_OZ],
  ml: ['ml', 1],
  l: ['ml', 1000],
  pt: ['ml', 473.176473],
  qt: ['ml', 946.352946],
  gal: ['ml', 3785.411784],
  ct: ['each', 1],
  each: ['each', 1],
  pk: ['each', 1],
};

/**
 * Read a Kroger size string such as "16 oz", "1/2 gal", "2.5 lb" or "12 ct" into
 * our units. Returns null for sizes it can't read (e.g. "1 bunch"), so callers can
 * put those last instead of guessing.
 */
export function parsePackageSize(size: string): { quantity: number; unit: Unit } | null {
  const m = /^\s*(\d+(?:\.\d+)?)(?:\s*\/\s*(\d+))?\s*(fl\.?\s*oz|[a-z]+)\b/i.exec(size);
  if (!m) return null;
  const amount = m[2] ? Number(m[1]) / Number(m[2]) : Number(m[1]);
  const key = m[3]!.toLowerCase().replace(/fl\.?\s*oz/, 'fl oz');
  const unit = SIZE_UNITS[key];
  if (!unit || !(amount > 0)) return null;
  return { quantity: amount * unit[1], unit: unit[0] };
}

/** "$0.19/oz", or "0.4¢/oz" for things cheaper than a cent per unit. */
export function formatUnitPrice(p: UnitPrice): string {
  return p.cents < 1
    ? `${p.cents.toFixed(1)}¢/${p.per}`
    : `$${(p.cents / 100).toFixed(2)}/${p.per}`;
}
