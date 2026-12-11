import { buildShoppingList, packagesNeeded } from '../cost';
import { PERISHABLE_SECTIONS, type Cents, type Product, type Recipe } from '../types';
import {
  DAYS,
  type HouseholdMember,
  type PlannedMeal,
  type PlanEvaluation,
  type PlannerOptions,
  type Selection,
} from './types';

/** Portions are never scaled below this share of full size to squeeze into a budget. */
export const MIN_PORTION_SCALE = 0.6;

/** Everything about a planning problem that doesn't change while searching. */
export interface PlanContext {
  recipes: ReadonlyMap<string, Recipe>;
  products: ReadonlyMap<string, Product>;
  prices: ReadonlyMap<string, Cents>;
  members: readonly HouseholdMember[];
  /** Weekly calorie target per member (daily x 7 x coverage). */
  targets: number[];
  budgetCents: Cents;
  options: PlannerOptions;
}

interface Cooked {
  recipe: Recipe;
  /** Servings cooked per unit of household portion (1, or 2 when it also feeds tomorrow's lunch). */
  batches: number;
}

function cookedMeals(
  ctx: PlanContext,
  sel: Selection,
): { cooked: Cooked[]; weeklyCaloriesPerPortion: number } {
  const cooked: Cooked[] = [];
  let calories = 0;
  const get = (id: string) => {
    const r = ctx.recipes.get(id);
    if (!r) throw new Error(`Unknown recipe "${id}"`);
    return r;
  };
  for (let d = 0; d < DAYS; d++) {
    const breakfast = get(sel.breakfast[d]!);
    cooked.push({ recipe: breakfast, batches: 1 });
    calories += breakfast.nutrition.calories;

    const lunchId = sel.lunch[d];
    if (lunchId === null || lunchId === undefined) {
      // Leftovers: the calories come from yesterday's dinner, already cooked double.
      calories += get(sel.dinner[d - 1]!).nutrition.calories;
    } else {
      const lunch = get(lunchId);
      cooked.push({ recipe: lunch, batches: 1 });
      calories += lunch.nutrition.calories;
    }

    const dinner = get(sel.dinner[d]!);
    const feedsTomorrow = d + 1 < DAYS && sel.lunch[d + 1] === null;
    cooked.push({ recipe: dinner, batches: feedsTomorrow ? 2 : 1 });
    calories += dinner.nutrition.calories;
  }
  return { cooked, weeklyCaloriesPerPortion: calories };
}

/** Total cost and waste for cooking the given meals, without building a full shopping list. */
function quickCost(
  ctx: PlanContext,
  cooked: readonly Cooked[],
  servingsPerMeal: number,
): { cost: number; waste: number } {
  const used = new Map<string, number>();
  for (const { recipe, batches } of cooked) {
    const scale = (servingsPerMeal * batches) / recipe.servings;
    for (const ing of recipe.ingredients)
      used.set(ing.productId, (used.get(ing.productId) ?? 0) + ing.quantity * scale);
  }
  let cost = 0;
  let waste = 0;
  for (const [productId, quantity] of used) {
    const product = ctx.products.get(productId)!;
    const price = ctx.prices.get(productId);
    if (price === undefined) return { cost: Infinity, waste: 0 };
    if (product.isStaple) {
      cost += price;
      continue;
    }
    const packages = packagesNeeded(quantity, product.packageSize);
    cost += packages * price;
    if (PERISHABLE_SECTIONS.includes(product.section)) {
      waste += (packages - quantity / product.packageSize) * price;
    }
  }
  return { cost, waste };
}

function countRepeats(ids: ReadonlyArray<string | null>): number {
  const present = ids.filter((x): x is string => x !== null);
  return present.length - new Set(present).size;
}

/**
 * Score a weekly selection. Lower is better. Portions are sized per person so their
 * calories hit target (within min/max portion); if that's over budget, all portions
 * shrink together (down to MIN_PORTION_SCALE) until the plan fits.
 *
 * Pass `fixedScale` to keep portions at a given scale instead, as when the user edits
 * a plan: a swap then shows its true effect on the budget rather than quietly
 * shrinking everyone's portions.
 */
export function evaluate(
  ctx: PlanContext,
  sel: Selection,
  full = false,
  fixedScale?: number,
): PlanEvaluation {
  const { options } = ctx;
  const w = options.weights;
  const { cooked, weeklyCaloriesPerPortion: C } = cookedMeals(ctx, sel);

  const portions = ctx.targets.map((t) =>
    Math.min(options.maxPortion, Math.max(options.minPortion, t / C)),
  );
  const householdPortion = portions.reduce((a, b) => a + b, 0);

  let scale = fixedScale ?? 1;
  let { cost, waste } = quickCost(ctx, cooked, householdPortion * scale);
  if (fixedScale === undefined && cost > ctx.budgetCents) {
    const floor = quickCost(ctx, cooked, householdPortion * MIN_PORTION_SCALE);
    if (floor.cost > ctx.budgetCents) {
      scale = MIN_PORTION_SCALE;
      ({ cost, waste } = floor);
    } else {
      // Cost only rises with servings, so binary search the largest scale that fits.
      let lo = MIN_PORTION_SCALE;
      let hi = 1;
      let best = floor;
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) / 2;
        const r = quickCost(ctx, cooked, householdPortion * mid);
        if (r.cost <= ctx.budgetCents) {
          lo = mid;
          best = r;
        } else hi = mid;
      }
      scale = lo;
      ({ cost, waste } = best);
    }
  }

  const planned = portions.map((p) => p * scale * C);
  const target = ctx.targets.reduce((a, b) => a + b, 0);
  const calorieError =
    planned.reduce((sum, p, i) => sum + Math.abs(p - ctx.targets[i]!), 0) / target;
  const overBudget = Math.max(0, cost - ctx.budgetCents);
  const repeats = {
    breakfast: countRepeats(sel.breakfast),
    lunch: countRepeats(sel.lunch),
    dinner: countRepeats(sel.dinner),
  };
  const leftoverLunches = sel.lunch.filter((x) => x === null).length;

  const score =
    (overBudget / 100) * w.overBudgetPerDollar +
    calorieError * 100 * w.caloriePerPct +
    (waste / 100) * w.wastePerDollar +
    (cost / ctx.budgetCents) * 100 * w.spendPerPct +
    repeats.breakfast * w.breakfastRepeat +
    repeats.lunch * w.lunchRepeat +
    repeats.dinner * w.dinnerRepeat +
    leftoverLunches * w.leftoverLunch;

  const servings = householdPortion * scale;
  return {
    costCents: cost,
    budgetCents: ctx.budgetCents,
    budgetLeftCents: ctx.budgetCents - cost,
    withinBudget: overBudget === 0,
    portionScale: scale,
    members: ctx.members.map((m, i) => ({
      name: m.name,
      portion: portions[i]! * scale,
      plannedCalories: planned[i]!,
      targetCalories: ctx.targets[i]!,
    })),
    caloriesPlanned: planned.reduce((a, b) => a + b, 0),
    calorieTarget: target,
    calorieError,
    wasteCents: Math.round(waste),
    repeats,
    leftoverLunches,
    score,
    meals: full ? mealsOf(ctx, sel, servings) : [],
    shoppingList: full
      ? buildShoppingList(
          cooked.map((c) => ({ recipe: c.recipe, servings: servings * c.batches })),
          ctx.products,
          new Map([...ctx.prices].map(([id, priceCents]) => [id, { priceCents }])),
        )
      : { lines: [], totalCents: cost, unpricedProductIds: [] },
  };
}

function mealsOf(ctx: PlanContext, sel: Selection, servings: number): PlannedMeal[] {
  const meals: PlannedMeal[] = [];
  const add = (day: number, meal: PlannedMeal['meal'], recipeId: string, isLeftover: boolean) =>
    meals.push({
      day,
      meal,
      recipeId,
      isLeftover,
      servings,
      calories: ctx.recipes.get(recipeId)!.nutrition.calories * servings,
    });
  for (let d = 0; d < DAYS; d++) {
    add(d, 'breakfast', sel.breakfast[d]!, false);
    const lunch = sel.lunch[d];
    add(d, 'lunch', lunch ?? sel.dinner[d - 1]!, lunch === null);
    add(d, 'dinner', sel.dinner[d]!, false);
  }
  return meals;
}
