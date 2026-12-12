import type { DiscoverIngredient } from '../discover/spoonacular';

/**
 * Reading an ingredient line the way a person wrote it ("1 1/2 cups chopped onion,
 * divided") into an amount, a unit and the plain ingredient name, so it can be matched
 * to a Kroger product and looked up for nutrition.
 */

export interface ParsedIngredient {
  /** The line as written, trimmed. */
  original: string;
  /** 0 when the line gives no amount ("salt to taste"). */
  amount: number;
  /** Canonical unit ("cup", "tbsp", "oz", ...), or "" for a count ("2 eggs"). */
  unit: string;
  /** Plain ingredient name for matching, e.g. "onion". */
  name: string;
}

const FRACTIONS: Record<string, string> = {
  '½': '1/2',
  '⅓': '1/3',
  '⅔': '2/3',
  '¼': '1/4',
  '¾': '3/4',
  '⅕': '1/5',
  '⅛': '1/8',
  '⅜': '3/8',
  '⅝': '5/8',
  '⅞': '7/8',
  '⅙': '1/6',
};

/** Spellings of each unit, mapped to the canonical name the converters understand. */
const UNIT_ALIASES: Record<string, string> = {
  cup: 'cup',
  cups: 'cup',
  c: 'cup',
  tablespoon: 'tbsp',
  tablespoons: 'tbsp',
  tbsp: 'tbsp',
  tbsps: 'tbsp',
  tbs: 'tbsp',
  tbl: 'tbsp',
  T: 'tbsp',
  teaspoon: 'tsp',
  teaspoons: 'tsp',
  tsp: 'tsp',
  tsps: 'tsp',
  t: 'tsp',
  ounce: 'oz',
  ounces: 'oz',
  oz: 'oz',
  pound: 'lb',
  pounds: 'lb',
  lb: 'lb',
  lbs: 'lb',
  gram: 'g',
  grams: 'g',
  g: 'g',
  kilogram: 'kg',
  kilograms: 'kg',
  kg: 'kg',
  milliliter: 'ml',
  milliliters: 'ml',
  millilitre: 'ml',
  millilitres: 'ml',
  ml: 'ml',
  liter: 'l',
  liters: 'l',
  litre: 'l',
  litres: 'l',
  l: 'l',
  pint: 'pint',
  pints: 'pint',
  quart: 'quart',
  quarts: 'quart',
  gallon: 'gallon',
  gallons: 'gallon',
  clove: 'clove',
  cloves: 'clove',
  slice: 'slice',
  slices: 'slice',
  can: 'can',
  cans: 'can',
  jar: 'jar',
  jars: 'jar',
  package: 'package',
  packages: 'package',
  pkg: 'package',
  bag: 'bag',
  bags: 'bag',
  box: 'box',
  boxes: 'box',
  carton: 'carton',
  bottle: 'bottle',
  container: 'container',
  bunch: 'bunch',
  bunches: 'bunch',
  head: 'head',
  heads: 'head',
  stalk: 'stalk',
  stalks: 'stalk',
  sprig: 'sprig',
  sprigs: 'sprig',
  pinch: 'pinch',
  dash: 'dash',
  handful: 'handful',
  stick: 'stick',
  sticks: 'stick',
  piece: 'piece',
  pieces: 'piece',
  fillet: 'fillet',
  fillets: 'fillet',
};

const CONTAINERS = new Set([
  'can',
  'jar',
  'package',
  'bag',
  'box',
  'carton',
  'bottle',
  'container',
]);

/** Words that describe preparation or size, not which product to buy. */
const DESCRIPTORS = new Set([
  'chopped',
  'diced',
  'minced',
  'sliced',
  'fresh',
  'freshly',
  'finely',
  'roughly',
  'coarsely',
  'thinly',
  'thickly',
  'large',
  'medium',
  'small',
  'extra',
  'boneless',
  'skinless',
  'peeled',
  'seeded',
  'grated',
  'divided',
  'packed',
  'softened',
  'melted',
  'rinsed',
  'drained',
  'trimmed',
  'halved',
  'quartered',
  'cubed',
  'crushed',
  'beaten',
  'lightly',
  'optional',
  'about',
  'heaping',
  'level',
  'room',
  'temperature',
  'cold',
  'warm',
  'hot',
  'plus',
  'more',
  'for',
  'serving',
  'garnish',
  'to',
  'taste',
  'of',
  'a',
  'an',
  'the',
]);

const NUMBER = String.raw`(?:\d+\s+\d+/\d+|\d+/\d+|\d*\.\d+|\d+)`;
const AMOUNT = new RegExp(String.raw`^(${NUMBER})(?:\s*(?:-|–|to|or)\s*(${NUMBER}))?\s*`, 'i');

export function parseNumber(s: string): number {
  const t = s.trim();
  const mixed = /^(\d+)\s+(\d+)\/(\d+)$/.exec(t);
  if (mixed) return Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]);
  const frac = /^(\d+)\/(\d+)$/.exec(t);
  if (frac) return Number(frac[2]) === 0 ? 0 : Number(frac[1]) / Number(frac[2]);
  const n = Number(t);
  return Number.isFinite(n) ? n : 0;
}

function normalize(line: string): string {
  let s = line.replace(/\s+/g, ' ').trim();
  for (const [glyph, ascii] of Object.entries(FRACTIONS)) {
    // "1½" -> "1 1/2", "½" -> "1/2"
    s = s.replace(new RegExp(`(\\d)${glyph}`, 'g'), `$1 ${ascii}`).replaceAll(glyph, ascii);
  }
  return s.replace(/^[-*•·\s]+/, '').replace(/⁄/g, '/');
}

/** Reads a leading unit word, if any. "T" (tablespoon) and "t" (teaspoon) are case-sensitive. */
function readUnit(rest: string): { unit: string; rest: string } | null {
  const flOz = /^(fl\.?\s*oz\.?|fluid\s+ounces?)\b\s*/i.exec(rest);
  if (flOz) return { unit: 'fl oz', rest: rest.slice(flOz[0].length) };
  const m = /^([A-Za-z]+)\.?(?=\s|$|,)\s*/.exec(rest);
  if (!m) return null;
  const word = m[1]!;
  const unit = word === 'T' || word === 't' ? UNIT_ALIASES[word] : UNIT_ALIASES[word.toLowerCase()];
  if (!unit) return null;
  // A lone "c", "t" or "l" must be followed by something, or it's part of a name.
  return { unit, rest: rest.slice(m[0].length) };
}

/**
 * The plain ingredient name: no notes, parentheticals, alternatives or prep words.
 * The first part of the line with a real word wins, so "2 boneless, skinless chicken
 * breasts" is "chicken breasts", not nothing. With `dropUnits`, unit words go too.
 */
export function cleanName(raw: string, dropUnits = false): string {
  const parts = raw
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/\[[^\]]*\]/g, ' ')
    .split(/,|;|\s+-\s+|\bor\b|\bfor\b|\bto taste\b/);
  for (const part of parts) {
    const words = part
      .replace(/[^a-z\s'-]/g, ' ')
      .split(/\s+/)
      .map((w) => w.replace(/^[-']+|[-']+$/g, ''))
      .filter((w) => w && !DESCRIPTORS.has(w) && !(dropUnits && w in UNIT_ALIASES));
    if (words.length) return words.join(' ');
  }
  return '';
}

export function parseIngredientLine(line: string): ParsedIngredient {
  const original = line.replace(/\s+/g, ' ').trim();
  let rest = normalize(line);
  let amount = 0;
  let unit = '';

  const a = AMOUNT.exec(rest);
  if (a) {
    // A range ("2-3 cloves") buys the larger amount.
    amount = Math.max(parseNumber(a[1]!), a[2] ? parseNumber(a[2]) : 0);
    rest = rest.slice(a[0].length);
  } else {
    // "a pinch of salt", "a dash of hot sauce": the article counts as one when a unit follows.
    const article = /^an?\s+/i.exec(rest);
    if (article && readUnit(rest.slice(article[0].length))) {
      amount = 1;
      rest = rest.slice(article[0].length);
    }
  }

  // "1 (15 ounce) can black beans": the container's size is the real amount.
  const inner = /^\((\S+(?:\s+\d+\/\d+)?)\s*-?\s*([a-zA-Z. ]+?)\)\s*/.exec(rest);
  if (inner) {
    const size = parseNumber(inner[1]!);
    const innerUnit = readUnit(inner[2]!.trim());
    const after = readUnit(rest.slice(inner[0].length));
    if (size > 0 && innerUnit && after && CONTAINERS.has(after.unit)) {
      amount = (amount || 1) * size;
      unit = innerUnit.unit;
      rest = after.rest;
    }
  }

  if (!unit) {
    const u = readUnit(rest);
    if (u && (amount > 0 || ['pinch', 'dash', 'handful'].includes(u.unit))) {
      unit = u.unit;
      rest = u.rest;
      if (!amount) amount = 1;
    }
  }

  return { original, amount, unit, name: cleanName(rest) || cleanName(original, true) };
}

// ---------------------------------------------------------------------------------
// Rough weights, for nutrition and for buying by weight

/** Grams per millilitre for ingredients far from water's density. */
const DENSITY: Array<[RegExp, number]> = [
  [/flour/, 0.53],
  [/powdered sugar|confectioners/, 0.5],
  [/brown sugar/, 0.9],
  [/sugar/, 0.85],
  [/oat/, 0.38],
  [/rice/, 0.8],
  [/quinoa|lentil|bean|chickpea/, 0.75],
  [/cheese/, 0.45],
  [/spinach|kale|lettuce|greens|arugula|cilantro|parsley|basil/, 0.12],
  [/broccoli|cauliflower/, 0.38],
  [/oil/, 0.92],
  [/butter/, 0.96],
  [/honey|syrup|molasses/, 1.4],
  [/peanut butter|almond butter/, 1.08],
  [/nut|almond|walnut|pecan|cashew/, 0.55],
  [/salt/, 1.2],
];

/** Typical weight of one item, for lines like "2 eggs" or "1 onion". */
const EACH_GRAMS: Array<[RegExp, number]> = [
  [/garlic/, 3],
  [/egg/, 50],
  [/onion|shallot/, 110],
  [/potato/, 210],
  [/tomato/, 120],
  [/carrot/, 60],
  [/celery/, 40],
  [/bell pepper|pepper/, 120],
  [/jalape|chili|chile/, 15],
  [/banana/, 118],
  [/apple|pear/, 180],
  [/orange/, 140],
  [/lemon/, 60],
  [/lime/, 45],
  [/avocado/, 150],
  [/zucchini|cucumber/, 200],
  [/chicken breast|breast/, 200],
  [/chicken thigh|thigh/, 110],
  [/fillet|salmon|tilapia|cod/, 140],
  [/tortilla/, 45],
  [/bread|toast/, 30],
  [/bun|roll|bagel|english muffin/, 75],
  [/scallion|green onion/, 15],
];

/** Typical grams of one item with this name, if known. */
export function gramsEach(name: string): number | null {
  return EACH_GRAMS.find(([re]) => re.test(name))?.[1] ?? null;
}

/** Units that mean a whole package or bundle ("2 cans", "1 bunch"). */
export const PACKAGE_UNITS = new Set([...CONTAINERS, 'bunch', 'head']);

/** Units with a known weight or volume. */
export function isMeasuredUnit(unit: string): boolean {
  return unit in UNIT_ML || unit in UNIT_G;
}

const UNIT_ML: Record<string, number> = {
  ml: 1,
  l: 1000,
  tsp: 4.93,
  tbsp: 14.79,
  cup: 240,
  'fl oz': 29.57,
  pint: 473,
  quart: 946,
  gallon: 3785,
  pinch: 0.3,
  dash: 0.6,
};
const UNIT_G: Record<string, number> = { g: 1, kg: 1000, oz: 28.35, lb: 453.6, stick: 113 };
const COUNTED = new Set(['', 'piece', 'slice', 'clove', 'fillet', 'head', 'stalk', 'sprig']);

/**
 * About how many grams a parsed line is, or null when there's no way to tell
 * ("1 bunch cilantro", "salt to taste"). Good to a few percent for weighed or
 * measured lines, rougher for counted ones.
 */
export function estimateGrams(
  ing: Pick<ParsedIngredient, 'amount' | 'unit' | 'name'>,
): number | null {
  if (!(ing.amount > 0)) return null;
  if (ing.unit in UNIT_G) return ing.amount * UNIT_G[ing.unit]!;
  if (ing.unit in UNIT_ML) {
    const density = DENSITY.find(([re]) => re.test(ing.name))?.[1] ?? 1;
    return ing.amount * UNIT_ML[ing.unit]! * density;
  }
  if (COUNTED.has(ing.unit)) {
    const each =
      ing.unit === 'slice' ? 30 : (EACH_GRAMS.find(([re]) => re.test(ing.name))?.[1] ?? null);
    return each === null ? null : ing.amount * each;
  }
  return null;
}

/** A store-aisle hint from the name, so products found by a live search land in a sensible section. */
export function aisleHint(name: string): string | null {
  const n = name.toLowerCase();
  if (/frozen/.test(n)) return 'frozen';
  if (/canned|can |broth|stock|tomato sauce|tomato paste|beans/.test(n)) return 'canned';
  if (
    /oil|vinegar|salt|black pepper|^pepper$|cumin|paprika|oregano|cinnamon|spice|powder|seasoning/.test(
      n,
    )
  )
    return 'spices';
  if (/chicken|beef|pork|turkey|sausage|bacon|salmon|shrimp|fish|tilapia|cod|steak/.test(n))
    return 'meat';
  if (/milk|cheese|yogurt|butter|cream|egg/.test(n)) return 'dairy';
  if (/bread|tortilla|bun|bagel|roll/.test(n)) return 'bakery';
  if (/rice|pasta|noodle|spaghetti|oat|quinoa|cereal/.test(n)) return 'pasta rice';
  if (
    /onion|garlic|tomato|potato|carrot|celery|pepper|lettuce|spinach|kale|apple|banana|lemon|lime|avocado|cilantro|parsley|basil|zucchini|cucumber|broccoli|mushroom|ginger|berr/.test(
      n,
    )
  )
    return 'produce';
  return null;
}

/** The shape the product matcher and quantity converter already take. */
export function toMatchable(ing: ParsedIngredient): DiscoverIngredient {
  const grams = estimateGrams(ing);
  return {
    name: ing.name,
    original: ing.original,
    amount: ing.amount,
    unit: ing.unit,
    // Weighing first lets "2 chicken breasts" buy grams of chicken and "1 cup flour" buy
    // about 127 g, not 240.
    metric: grams !== null ? { amount: grams, unit: 'g' } : null,
    aisle: aisleHint(ing.name),
  };
}
