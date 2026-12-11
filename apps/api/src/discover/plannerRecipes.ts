import {
  MEAL_TYPES,
  type Allergen,
  parsePackageSize,
  PlannerError,
  type MealType,
  type Product,
  type Recipe,
  type RecipeIngredient,
  type StoreSection,
} from '@meal-planner/core';
import { sortByUnitPrice, type KrogerClient } from '../kroger';
import type { StoreCatalog } from '../plans/plannerInput';
import {
  DiscoverNotConfiguredError,
  type DiscoverIngredient,
  type DiscoverSource,
  type PlanningRecipe,
} from './spoonacular';

/**
 * Spoonacular recipes in a week plan.
 *
 * A plan keeps only "spoonacular:<meal>:<id>", which Spoonacular's terms allow us to
 * store. Each time the week is priced, the recipe's ingredients and nutrition are looked
 * up again (cached for at most an hour) and every ingredient is matched to a product at
 * the shopper's store: first one of our own priced products, then a live Kroger search.
 * Ingredients that match nothing are left out of the total and reported, so the app can
 * say which ones still need buying.
 */

const EXTERNAL_ID = new RegExp(`^spoonacular:(${MEAL_TYPES.join('|')}):(\\d+)$`);

export function externalRecipeId(meal: MealType, spoonacularId: number): string {
  return `spoonacular:${meal}:${spoonacularId}`;
}

export function parseExternalId(id: string): { meal: MealType; spoonacularId: number } | null {
  const m = EXTERNAL_ID.exec(id);
  return m ? { meal: m[1] as MealType, spoonacularId: Number(m[2]) } : null;
}

/** Ingredients of one Discover recipe that couldn't be priced at the store. */
export interface NotPriced {
  recipeId: string;
  name: string;
  ingredients: string[];
}

// ---------------------------------------------------------------------------------
// Matching an ingredient name to a product

const SKIP = new Set(['water', 'ice', 'hot water', 'cold water', 'warm water', 'ice cubes']);

function singular(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && /(oes|ches|shes)$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

function words(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map(singular);
}

/**
 * The product whose name best matches an ingredient: it must contain the ingredient's
 * main word ("onion" in "red onion") and share more than a third of all words, so
 * "red onion" won't become yellow onions but "olive oil" finds extra virgin olive oil.
 */
export function matchProduct(name: string, products: readonly Product[]): Product | null {
  const want = words(name);
  const head = want[want.length - 1];
  if (!head) return null;
  let best: Product | null = null;
  let bestScore = 0;
  for (const p of products) {
    const have = new Set(words(p.searchTerm));
    if (!have.has(head)) continue;
    const shared = want.filter((w) => have.has(w)).length;
    const score = shared / new Set([...want, ...have]).size;
    if (score > bestScore) {
      best = p;
      bestScore = score;
    }
  }
  return bestScore > 1 / 3 + 1e-9 ? best : null;
}

// ---------------------------------------------------------------------------------
// Converting an amount to the product's unit

const MASS: Record<string, number> = {
  g: 1,
  gram: 1,
  kg: 1000,
  kilogram: 1000,
  oz: 28.35,
  ounce: 28.35,
  lb: 453.6,
  pound: 453.6,
};
const VOLUME: Record<string, number> = {
  ml: 1,
  milliliter: 1,
  l: 1000,
  liter: 1000,
  tsp: 4.93,
  teaspoon: 4.93,
  t: 4.93,
  tbsp: 14.79,
  tablespoon: 14.79,
  cup: 240,
  c: 240,
  'fl oz': 29.57,
  pint: 473,
  quart: 946,
  gallon: 3785,
};
const COUNT = new Set([
  '',
  'each',
  'whole',
  'small',
  'medium',
  'large',
  'extra large',
  'piece',
  'clove',
  'serving',
  'slice',
  'head',
  'stalk',
  'fillet',
  'breast',
  'thigh',
]);

function measure(
  amount: number,
  unit: string,
): { kind: 'mass' | 'volume' | 'count'; value: number } | null {
  if (!(amount > 0)) return null;
  const u = unit.toLowerCase().replace(/\./g, '').split(/\s+/).map(singular).join(' ').trim();
  if (u in MASS) return { kind: 'mass', value: amount * MASS[u]! };
  if (u in VOLUME) return { kind: 'volume', value: amount * VOLUME[u]! };
  if (COUNT.has(u)) return { kind: 'count', value: amount };
  return null;
}

/**
 * How much of a product an ingredient uses, in the product's unit. Grams and
 * millilitres are treated as interchangeable (close enough for most groceries). When
 * the amount can't be converted ("1 bunch", "to taste"), one package is assumed.
 */
export function quantityIn(
  ing: DiscoverIngredient,
  product: Pick<Product, 'unit' | 'packageSize'>,
): number {
  const options = [
    ing.metric && measure(ing.metric.amount, ing.metric.unit),
    measure(ing.amount, ing.unit),
  ];
  for (const m of options) {
    if (!m) continue;
    if (product.unit === 'each' && m.kind === 'count') return m.value;
    if (product.unit !== 'each' && m.kind !== 'count') return m.value;
  }
  if (product.unit === 'each') return ing.amount > 0 ? Math.ceil(ing.amount) : 1;
  return product.packageSize;
}

// ---------------------------------------------------------------------------------
// Live Kroger search for ingredients our catalog doesn't carry

export function sectionForAisle(aisle: string | null): StoreSection {
  const a = (aisle ?? '').toLowerCase();
  if (a.includes('produce')) return 'produce';
  if (a.includes('meat') || a.includes('seafood')) return 'meat-seafood';
  if (a.includes('dairy') || a.includes('cheese') || a.includes('egg')) return 'dairy-eggs';
  if (a.includes('bakery') || a.includes('bread')) return 'bakery';
  if (a.includes('spice') || a.includes('oil') || a.includes('vinegar')) return 'spices-oils';
  if (a.includes('pasta') || a.includes('rice') || a.includes('cereal')) return 'grains-pasta';
  if (a.includes('canned') || a.includes('jarred')) return 'canned-goods';
  if (a.includes('frozen')) return 'frozen';
  return 'pantry';
}

const ALLERGEN_WORDS: Array<[Allergen, RegExp]> = [
  [
    'meat',
    /\b(chicken|beef|steak|turkey|lamb|veal|duck|pork|bacon|ham|sausage|prosciutto|pepperoni|salami|chorizo|meat)/,
  ],
  ['pork', /\b(pork|bacon|ham|sausage|prosciutto|pepperoni|salami|chorizo|pancetta)/],
  ['fish', /\b(fish|salmon|tuna|cod|tilapia|trout|anchov|sardine|halibut|mahi)/],
  ['shellfish', /\b(shrimp|prawn|crab|lobster|scallop|clam|mussel|oyster)/],
  [
    'dairy',
    /\b(milk|cheese|butter(?!nut)|cream(?! of tartar)|yogurt|ghee|parmesan|mozzarella|cheddar|feta|ricotta)/,
  ],
  ['egg', /\b(egg(?!plant)|mayonnaise|mayo)/],
  [
    'gluten',
    /\b(flour|bread|pasta|spaghetti|penne|noodle|wheat|barley|couscous|tortilla|bun|cracker|panko|soy sauce)/,
  ],
  ['nuts', /\b(nut(?!meg)|almond|peanut|pecan|walnut|cashew|pistachio|hazelnut)/],
];

/**
 * Allergens a product found by a live search probably contains, from its words. Our
 * own products are labelled by hand; this keeps diets working for the rest. Plant
 * milks and butters ("almond milk", "peanut butter") aren't counted as dairy.
 */
export function guessAllergens(text: string): Allergen[] {
  const t = text.toLowerCase();
  const plant =
    /\b(almond|soy|oat|coconut|rice|cashew|peanut|apple)\s+(milk|butter|cream|yogurt)/.test(t);
  return ALLERGEN_WORDS.filter(([a, re]) => re.test(t) && !(a === 'dairy' && plant)).map(
    ([a]) => a,
  );
}

export interface FoundProduct {
  product: Product;
  priceCents: number;
}

/**
 * Finds the cheapest Kroger product (by unit price) for an ingredient at a store.
 * Results are Kroger data, so they may be kept; an hour keeps prices fresh.
 */
export class KrogerProductFinder {
  private readonly cache = new Map<string, { at: number; found: FoundProduct | null }>();
  private static readonly TTL_MS = 60 * 60 * 1000;

  constructor(
    private readonly kroger: Pick<KrogerClient, 'searchProducts'>,
    private readonly now: () => number = Date.now,
  ) {}

  async find(ing: DiscoverIngredient, locationId: string): Promise<FoundProduct | null> {
    const key = `${locationId}|${ing.name}`;
    const hit = this.cache.get(key);
    if (hit && this.now() - hit.at < KrogerProductFinder.TTL_MS) return hit.found;

    const items = sortByUnitPrice(await this.kroger.searchProducts(ing.name, locationId, 10));
    let found: FoundProduct | null = null;
    for (const item of items) {
      const size = parsePackageSize(item.size);
      if (item.priceCents === null || !size) continue;
      const section = sectionForAisle(ing.aisle);
      found = {
        product: {
          id: `kroger:${item.krogerProductId}`,
          name: [item.brand, item.description].filter(Boolean).join(' ') + `, ${item.size}`,
          krogerProductId: item.krogerProductId,
          searchTerm: ing.name,
          packageSize: size.quantity,
          unit: size.unit,
          section,
          isStaple: section === 'spices-oils',
          contains: guessAllergens(`${ing.name} ${item.description}`),
        },
        priceCents: item.priceCents,
      };
      break;
    }
    this.cache.set(key, { at: this.now(), found });
    return found;
  }
}

// ---------------------------------------------------------------------------------
// Adding the week's Discover recipes to the store catalog

export function toPlannerRecipe(
  id: string,
  meal: MealType,
  r: PlanningRecipe,
  ingredients: RecipeIngredient[],
): Recipe {
  return {
    id,
    name: r.title,
    mealType: meal,
    servings: r.servings,
    nutrition: r.nutrition,
    prepMinutes: r.readyInMinutes ?? 0,
    steps: [],
    ingredients,
    creator: null,
    isTrending: false,
  };
}

/**
 * Adds every Discover recipe in `recipeIds` to the catalog, with its ingredients
 * matched to priced products at the store.
 */
export async function addDiscoverRecipes(
  catalog: StoreCatalog,
  recipeIds: ReadonlyArray<string | null>,
  deps: { discover?: DiscoverSource; finder: KrogerProductFinder; locationId: string },
): Promise<{ catalog: StoreCatalog; notPriced: NotPriced[] }> {
  const wanted = [
    ...new Set(recipeIds.filter((id): id is string => !!id && !!parseExternalId(id))),
  ];
  if (!wanted.length) return { catalog, notPriced: [] };
  if (!deps.discover) throw new DiscoverNotConfiguredError();
  const discover = deps.discover;

  const priced = [...catalog.products.values()].filter((p) => catalog.prices.has(p.id));
  const products = new Map(catalog.products);
  const prices = new Map(catalog.prices);
  const recipes: Recipe[] = [];
  const notPriced: NotPriced[] = [];

  const fetched = await Promise.all(
    wanted.map(async (id) => {
      const { meal, spoonacularId } = parseExternalId(id)!;
      return { id, meal, recipe: await discover.getForPlanning(spoonacularId) };
    }),
  );

  for (const { id, meal, recipe } of fetched) {
    if (!recipe) {
      throw new PlannerError(
        'A recipe you added from Discover is no longer available. Swap it for another meal.',
      );
    }
    const ingredients: RecipeIngredient[] = [];
    const missing: string[] = [];
    for (const ing of recipe.ingredients) {
      if (SKIP.has(ing.name)) continue;
      let product = matchProduct(ing.name, priced);
      if (!product) {
        const found = await deps.finder.find(ing, deps.locationId);
        if (found) {
          product = found.product;
          products.set(product.id, product);
          prices.set(product.id, found.priceCents);
        }
      }
      if (!product) {
        missing.push(ing.name);
        continue;
      }
      ingredients.push({
        productId: product.id,
        quantity: quantityIn(ing, product),
        display: ing.original,
      });
    }
    recipes.push(toPlannerRecipe(id, meal, recipe, ingredients));
    if (missing.length) notPriced.push({ recipeId: id, name: recipe.title, ingredients: missing });
  }

  return {
    catalog: { ...catalog, recipes: [...catalog.recipes, ...recipes], products, prices },
    notPriced,
  };
}
