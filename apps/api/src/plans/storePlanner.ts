import {
  buildShoppingList,
  evaluatePlan,
  groupBySection,
  planWeek,
  PlannerError,
  swapOptions as optionsForSlot,
  type HouseholdMember,
  type Macros,
  type MealType,
  type PlanEvaluation,
  type PlannerInput,
  type Product,
  type Recipe,
  type Selection,
} from '@meal-planner/core';
import type { KrogerClient } from '../kroger';
import { addDiscoverRecipes, KrogerProductFinder } from '../discover/plannerRecipes';
import type { DiscoverSource } from '../discover/spoonacular';
import type { PriceResult, PriceService } from '../prices/priceService';
import type { RecipeSource } from '../recipes/recipeSource';

/** The products lookup the store planner needs. */
export interface ProductsById {
  byIds(ids: readonly string[]): Promise<Product[]>;
}

export interface StorePlannerDeps {
  recipes: RecipeSource;
  prices: PriceService;
  products: ProductsById;
  /** Used to find Kroger products for Discover recipe ingredients. */
  kroger: Pick<KrogerClient, 'searchProducts'>;
  /** Spoonacular recipes added from the Discover tab; optional. */
  discover?: DiscoverSource;
}

/** One week's planning request: the store, the budget and who is eating. */
export interface WeekRequest {
  locationId: string;
  budgetCents: number;
  members: HouseholdMember[];
  ownedStaples?: string[];
  /** Products the household already has this week; they cost nothing. */
  onHand?: string[];
  seed?: number;
  /** Recipes from the week being replaced, which a new week leans away from. */
  avoidRecipeIds?: string[];
}

export interface SlotRef {
  day: number;
  meal: MealType;
}

/** Everything the planner needs for one store: recipes priced with substitutes applied. */
export interface StoreCatalog {
  recipes: Recipe[];
  products: Map<string, Product>;
  /** Effective price per package, keyed by the product actually bought. */
  prices: Map<string, number>;
  priceResults: PriceResult[];
  /** The product bought in place of each unavailable one. */
  substituteFor: Map<string, string>;
  /** Oldest price used, so the app can say "prices as of ...". */
  pricesAsOf: string | null;
  stale: boolean;
}

/**
 * Plans, re-prices and costs meals at one Kroger store. It binds the store-agnostic
 * planner in @meal-planner/core to the store's recipes, prices and substitutes, adds
 * any Discover recipes in the week, and shapes results the way the app shows them.
 */
export class StorePlanner {
  // Discover ingredients are looked up at Kroger; one finder keeps its cache warm.
  private readonly finder: KrogerProductFinder;

  constructor(private readonly deps: StorePlannerDeps) {
    this.finder = new KrogerProductFinder(deps.kroger);
  }

  /** Suggests a full week within budget. */
  async plan(req: WeekRequest) {
    const catalog = await loadStoreCatalog(this.deps, req.locationId);
    const result = namingRecipes(catalog, () => planWeek(plannerInput(req, catalog)));
    return {
      selection: result.selection,
      plan: present(result.evaluation, catalog),
      warnings: result.warnings,
      excluded: result.excluded,
      stats: result.stats,
    };
  }

  /** Prices a week the user has edited, including any Discover recipes in it. */
  async evaluate(req: WeekRequest, selection: Selection) {
    const { catalog, notPriced } = await this.catalogWith(req.locationId, selection);
    const ev = namingRecipes(catalog, () => evaluatePlan(plannerInput(req, catalog), selection));
    return { selection, plan: present(ev, catalog), notPriced };
  }

  /** Every recipe that could fill one slot, with the budget and calories it would leave. */
  async swapOptions(req: WeekRequest, selection: Selection, slot: SlotRef) {
    const { catalog } = await this.catalogWith(req.locationId, selection);
    return {
      slot,
      options: namingRecipes(catalog, () =>
        optionsForSlot(plannerInput(req, catalog), selection, slot),
      ),
    };
  }

  /**
   * What it costs to cook one recipe at a store, in whole packages. A preview of the
   * planner's cost model for a single recipe. Null when the recipe doesn't exist.
   */
  async recipeCost(locationId: string, recipeId: string, servings?: number) {
    const recipe = await this.deps.recipes.get(recipeId);
    if (!recipe) return null;
    const catalog = await priceCatalog(this.deps, locationId, [recipe]);
    const cooked = catalog.recipes[0]!;
    const serves = servings ?? recipe.servings;

    const list = buildShoppingList(
      [{ recipe: cooked, servings: serves }],
      catalog.products,
      new Map([...catalog.prices].map(([id, priceCents]) => [id, { priceCents }])),
    );
    const resultFor = new Map(catalog.priceResults.map((r) => [r.productId, r]));
    const originalOf = new Map([...catalog.substituteFor].map(([orig, sub]) => [sub, orig]));
    return {
      recipeId: recipe.id,
      locationId,
      servings: serves,
      totalCents: list.totalCents,
      lines: list.lines.map((line) => {
        const originalId = originalOf.get(line.productId) ?? line.productId;
        const pr = resultFor.get(originalId)!;
        return {
          ...line,
          status: pr.status,
          substitutesFor: pr.substituteProductId ? originalId : null,
          stale: pr.stale,
        };
      }),
      /** Ingredients with no price and no working substitute: the recipe should be flagged. */
      unavailableProductIds: catalog.priceResults
        .filter((r) => r.status === 'unavailable' || r.status === 'unmapped')
        .map((r) => r.productId),
      /** Oldest price used, so the app can say "prices as of ...". */
      pricesAsOf: catalog.pricesAsOf,
    };
  }

  /** The store's catalog plus any Discover recipes the week uses. */
  private async catalogWith(locationId: string, selection: Selection) {
    return addDiscoverRecipes(
      await loadStoreCatalog(this.deps, locationId),
      [...selection.breakfast, ...selection.lunch, ...selection.dinner, ...selection.snack],
      { discover: this.deps.discover, finder: this.finder, locationId },
    );
  }
}

/**
 * Gathers what the planner needs for one store: every recipe, with any unavailable
 * ingredient replaced by its priced substitute, plus prices for all products.
 * Ingredients with no price and no substitute are left unpriced, and the planner
 * excludes those recipes.
 *
 * User recipes also call this to list priced products. That use moves out when
 * ingredient matching gets a module of its own.
 */
export async function loadStoreCatalog(
  deps: Pick<StorePlannerDeps, 'recipes' | 'prices' | 'products'>,
  locationId: string,
): Promise<StoreCatalog> {
  return priceCatalog(deps, locationId, await deps.recipes.getAll());
}

async function priceCatalog(
  deps: Pick<StorePlannerDeps, 'prices' | 'products'>,
  locationId: string,
  // Diet tags are dropped: the planner checks diets against each ingredient's product.
  sourced: ReadonlyArray<Recipe & { dietTags?: unknown }>,
): Promise<StoreCatalog> {
  const productIds = [...new Set(sourced.flatMap((r) => r.ingredients.map((i) => i.productId)))];
  const priceResults = await deps.prices.getPrices(locationId, productIds);

  // Cook with the substitute when the original is unavailable, so package sizes and
  // prices both come from the product actually being bought.
  const substituteFor = new Map<string, string>();
  const prices = new Map<string, number>();
  for (const r of priceResults) {
    if (!r.price) continue;
    const bought = r.substituteProductId ?? r.productId;
    prices.set(bought, r.price.priceCents);
    if (r.substituteProductId) substituteFor.set(r.productId, r.substituteProductId);
  }

  const recipes: Recipe[] = sourced.map(({ dietTags: _tags, ...recipe }) => ({
    ...recipe,
    ingredients: recipe.ingredients.map((i) => {
      const sub = substituteFor.get(i.productId);
      return sub ? { ...i, productId: sub } : i;
    }),
  }));
  const usedIds = [...new Set([...productIds, ...substituteFor.values()])];
  const products = new Map((await deps.products.byIds(usedIds)).map((p) => [p.id, p]));
  const fetched = priceResults.flatMap((r) => (r.price ? [r.price.fetchedAt] : [])).sort();

  return {
    recipes,
    products,
    prices,
    priceResults,
    substituteFor,
    pricesAsOf: fetched[0] ?? null,
    stale: priceResults.some((r) => r.stale),
  };
}

function plannerInput(req: WeekRequest, catalog: StoreCatalog): PlannerInput {
  return {
    budgetCents: req.budgetCents,
    members: req.members,
    recipes: catalog.recipes,
    products: catalog.products,
    prices: catalog.prices,
    ownedStaples: req.ownedStaples ?? [],
    onHand: req.onHand ?? [],
    avoidRecipes: req.avoidRecipeIds ?? [],
    options: req.seed === undefined ? {} : { seed: req.seed },
  };
}

/** Planner errors quote recipes by id, like "lentil-soup"; say the recipe's name instead. */
function namingRecipes<T>(catalog: StoreCatalog, fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    if (!(err instanceof PlannerError)) throw err;
    let message = err.message;
    for (const r of catalog.recipes) message = message.replaceAll(`"${r.id}"`, `"${r.name}"`);
    throw new PlannerError(message);
  }
}

const roundMacros = (m: Macros): Macros => ({
  proteinG: Math.round(m.proteinG),
  carbsG: Math.round(m.carbsG),
  fatG: Math.round(m.fatG),
});

/** Shape a plan evaluation for the app: names on meals, list grouped by section. */
function present(ev: PlanEvaluation, catalog: StoreCatalog) {
  const recipes = new Map(catalog.recipes.map((r) => [r.id, r]));
  return {
    costCents: ev.costCents,
    budgetCents: ev.budgetCents,
    budgetLeftCents: ev.budgetLeftCents,
    withinBudget: ev.withinBudget,
    caloriesPlanned: Math.round(ev.caloriesPlanned),
    calorieTarget: Math.round(ev.calorieTarget),
    members: ev.members.map((m) => ({
      ...m,
      plannedCalories: Math.round(m.plannedCalories),
      targetCalories: Math.round(m.targetCalories),
      plannedMacros: roundMacros(m.plannedMacros),
      targetMacros: m.targetMacros && roundMacros(m.targetMacros),
    })),
    macrosPlanned: roundMacros(ev.macrosPlanned),
    macroError: ev.macroError,
    wasteCents: ev.wasteCents,
    meals: ev.meals.map((m) => ({
      ...m,
      name: recipes.get(m.recipeId)!.name,
      calories: Math.round(m.calories),
      caloriesPerServing: recipes.get(m.recipeId)!.nutrition.calories,
      /** One serving's calories and macros, so the app can log a meal as eaten. */
      nutritionPerServing: recipes.get(m.recipeId)!.nutrition,
      servingSize: recipes.get(m.recipeId)!.servingSize ?? null,
    })),
    shoppingList: {
      totalCents: ev.shoppingList.totalCents,
      sections: [...groupBySection(ev.shoppingList.lines)].map(([section, lines]) => ({
        section,
        lines: lines.map((l) => ({ ...l, quantityUsed: Math.round(l.quantityUsed * 10) / 10 })),
      })),
    },
    pricesAsOf: catalog.pricesAsOf,
    pricesStale: catalog.stale,
  };
}
