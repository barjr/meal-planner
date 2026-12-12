import { buildShoppingList, packagesNeeded } from '../cost';
import type { DailyTargets } from '../goals';
import { PERISHABLE_SECTIONS, type Cents, type Product, type Recipe } from '../types';
import {
  DAYS,
  type HouseholdMember,
  type Macros,
  type PlannedMeal,
  type PlanEvaluation,
  type PlannerOptions,
  type Selection,
} from './types';

/** Everything about a planning problem that doesn't change while searching. */
export interface PlanContext {
  recipes: ReadonlyMap<string, Recipe>;
  products: ReadonlyMap<string, Product>;
  prices: ReadonlyMap<string, Cents>;
  members: readonly HouseholdMember[];
  /** Weekly calorie target per member (daily x 7 x coverage). */
  targets: number[];
  /** Each member's daily targets from their goal, or null when they have no goal. */
  dailyTargets: Array<DailyTargets | null>;
  /** Weekly macro targets per member (daily x 7 x coverage), or null without a goal. */
  macroTargets: Array<Macros | null>;
  budgetCents: Cents;
  options: PlannerOptions;
  /** Recipes to steer away from (see PlannerInput.avoidRecipes). */
  avoid: ReadonlySet<string>;
}

interface Cooked {
  recipe: Recipe;
  /** Servings made: people x batches for meals (a dinner that feeds tomorrow's lunch is
   * cooked twice over), or the day's total snack servings. */
  servings: number;
}

interface Week {
  /** Breakfasts, lunches and dinners, cooked for everyone. */
  meals: Cooked[];
  /** Each day's snack recipe; how many servings depends on everyone's snack count. */
  snacks: Recipe[];
  /** Calories one person gets from a week of breakfasts, lunches and dinners. */
  mealCalories: number;
  /** Calories in one serving of each day's snack, summed over the week. */
  snackCalories: number;
  /** Macros one person gets from a week of breakfasts, lunches and dinners. */
  mealMacros: Macros;
  /** Macros in one serving of each day's snack, summed over the week. */
  snackMacros: Macros;
}

const zeroMacros = (): Macros => ({ proteinG: 0, carbsG: 0, fatG: 0 });

function addMacros(into: Macros, recipe: Recipe, times = 1): void {
  into.proteinG += recipe.nutrition.proteinG * times;
  into.carbsG += recipe.nutrition.carbsG * times;
  into.fatG += recipe.nutrition.fatG * times;
}

function week(ctx: PlanContext, sel: Selection): Week {
  const people = ctx.members.length;
  const meals: Cooked[] = [];
  const snacks: Recipe[] = [];
  let mealCalories = 0;
  let snackCalories = 0;
  const mealMacros = zeroMacros();
  const snackMacros = zeroMacros();
  const get = (id: string) => {
    const r = ctx.recipes.get(id);
    if (!r) throw new Error(`Unknown recipe "${id}"`);
    return r;
  };
  for (let d = 0; d < DAYS; d++) {
    const breakfast = get(sel.breakfast[d]!);
    meals.push({ recipe: breakfast, servings: people });
    mealCalories += breakfast.nutrition.calories;
    addMacros(mealMacros, breakfast);

    const lunchId = sel.lunch[d];
    if (lunchId === null || lunchId === undefined) {
      // Leftovers: the calories come from yesterday's dinner, already cooked double.
      const yesterday = get(sel.dinner[d - 1]!);
      mealCalories += yesterday.nutrition.calories;
      addMacros(mealMacros, yesterday);
    } else {
      const lunch = get(lunchId);
      meals.push({ recipe: lunch, servings: people });
      mealCalories += lunch.nutrition.calories;
      addMacros(mealMacros, lunch);
    }

    const dinner = get(sel.dinner[d]!);
    const feedsTomorrow = d + 1 < DAYS && sel.lunch[d + 1] === null;
    meals.push({ recipe: dinner, servings: people * (feedsTomorrow ? 2 : 1) });
    mealCalories += dinner.nutrition.calories;
    addMacros(mealMacros, dinner);

    const snack = get(sel.snack[d]!);
    snacks.push(snack);
    snackCalories += snack.nutrition.calories;
    addMacros(snackMacros, snack);
  }
  return { meals, snacks, mealCalories, snackCalories, mealMacros, snackMacros };
}

function withSnacks(w: Week, snacksPerDay: readonly number[]): Cooked[] {
  const servings = snacksPerDay.reduce((a, b) => a + b, 0);
  if (servings === 0) return w.meals;
  return [...w.meals, ...w.snacks.map((recipe) => ({ recipe, servings }))];
}

/**
 * Whole snack servings per person per day that bring each person closest to their
 * target. If that breaks the budget, snacks are trimmed from whoever has the most,
 * one at a time, since money is the hard constraint.
 */
function chooseSnacks(
  ctx: PlanContext,
  w: Week,
): { snacksPerDay: number[]; cooked: Cooked[]; cost: number; waste: number } {
  const max = ctx.options.maxSnacksPerDay;
  const snacksPerDay = ctx.targets.map((t) =>
    w.snackCalories > 0
      ? Math.min(max, Math.max(0, Math.round((t - w.mealCalories) / w.snackCalories)))
      : 0,
  );
  for (;;) {
    const cooked = withSnacks(w, snacksPerDay);
    const { cost, waste } = quickCost(ctx, cooked);
    const most = Math.max(...snacksPerDay);
    if (cost <= ctx.budgetCents || most === 0) return { snacksPerDay, cooked, cost, waste };
    snacksPerDay[snacksPerDay.lastIndexOf(most)]! -= 1;
  }
}

/** Total cost and waste for cooking the given meals, without building a full shopping list. */
function quickCost(ctx: PlanContext, cooked: readonly Cooked[]): { cost: number; waste: number } {
  const used = new Map<string, number>();
  for (const { recipe, servings } of cooked) {
    const scale = servings / recipe.servings;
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

/**
 * Mean relative error of protein, carbs and fat for one person. Each macro's miss is
 * capped at 100%, so a tiny target (a hand-set 1 g of fat, say) can't swamp the score
 * and outweigh the budget. A target of 0 g is skipped.
 */
/** Largest relative miss one macro can add to a person's macro error. */
export const MAX_MACRO_MISS = 1;

export function macroErrorOf(planned: Macros, target: Macros): number {
  let sum = 0;
  let n = 0;
  for (const key of ['proteinG', 'carbsG', 'fatG'] as const) {
    if (target[key] <= 0) continue;
    sum += Math.min(MAX_MACRO_MISS, Math.abs(planned[key] - target[key]) / target[key]);
    n++;
  }
  return n ? sum / n : 0;
}

function countRepeats(ids: ReadonlyArray<string | null>): number {
  const present = ids.filter((x): x is string => x !== null);
  return present.length - new Set(present).size;
}

/**
 * Score a weekly selection. Lower is better. Everyone eats exactly one serving of
 * breakfast, lunch and dinner, so those are cooked for the number of people. Portions
 * never change: each person's calories are matched by the recipes chosen plus a
 * whole number of snack servings a day, sized to their own target.
 */
export function evaluate(ctx: PlanContext, sel: Selection, full = false): PlanEvaluation {
  const w = ctx.options.weights;
  const wk = week(ctx, sel);
  const { snacksPerDay, cooked, cost, waste } = chooseSnacks(ctx, wk);

  const planned = snacksPerDay.map((k) => wk.mealCalories + k * wk.snackCalories);
  const target = ctx.targets.reduce((a, b) => a + b, 0);
  const calorieError =
    planned.reduce((sum, p, i) => sum + Math.abs(p - ctx.targets[i]!), 0) / target;

  const plannedMacros: Macros[] = snacksPerDay.map((k) => ({
    proteinG: wk.mealMacros.proteinG + k * wk.snackMacros.proteinG,
    carbsG: wk.mealMacros.carbsG + k * wk.snackMacros.carbsG,
    fatG: wk.mealMacros.fatG + k * wk.snackMacros.fatG,
  }));
  const macroErrors = ctx.macroTargets.flatMap((t, i) =>
    t ? [macroErrorOf(plannedMacros[i]!, t)] : [],
  );
  const macroError = macroErrors.length
    ? macroErrors.reduce((a, b) => a + b, 0) / macroErrors.length
    : null;
  const overBudget = Math.max(0, cost - ctx.budgetCents);
  const repeats = {
    breakfast: countRepeats(sel.breakfast),
    lunch: countRepeats(sel.lunch),
    dinner: countRepeats(sel.dinner),
    snack: countRepeats(sel.snack),
  };
  const leftoverLunches = sel.lunch.filter((x) => x === null).length;
  const reused = ctx.avoid.size
    ? [...sel.breakfast, ...sel.lunch, ...sel.dinner, ...sel.snack].filter(
        (id) => id !== null && ctx.avoid.has(id),
      ).length
    : 0;

  const score =
    (overBudget / 100) * w.overBudgetPerDollar +
    calorieError * 100 * w.caloriePerPct +
    (macroError ?? 0) * 100 * w.macroPerPct +
    (waste / 100) * w.wastePerDollar +
    (cost / ctx.budgetCents) * 100 * w.spendPerPct +
    repeats.breakfast * w.breakfastRepeat +
    repeats.lunch * w.lunchRepeat +
    repeats.dinner * w.dinnerRepeat +
    leftoverLunches * w.leftoverLunch +
    repeats.snack * w.snackRepeat +
    reused * w.previousWeek;

  return {
    costCents: cost,
    budgetCents: ctx.budgetCents,
    budgetLeftCents: ctx.budgetCents - cost,
    withinBudget: overBudget === 0,
    members: ctx.members.map((m, i) => ({
      name: m.name,
      snacksPerDay: snacksPerDay[i]!,
      plannedCalories: planned[i]!,
      targetCalories: ctx.targets[i]!,
      goal: m.goal?.goal ?? null,
      dailyTargets: ctx.dailyTargets[i]!,
      plannedMacros: plannedMacros[i]!,
      targetMacros: ctx.macroTargets[i]!,
    })),
    caloriesPlanned: planned.reduce((a, b) => a + b, 0),
    calorieTarget: target,
    calorieError,
    macrosPlanned: plannedMacros.reduce(
      (sum, m) => ({
        proteinG: sum.proteinG + m.proteinG,
        carbsG: sum.carbsG + m.carbsG,
        fatG: sum.fatG + m.fatG,
      }),
      zeroMacros(),
    ),
    macroError,
    wasteCents: Math.round(waste),
    repeats,
    leftoverLunches,
    score,
    meals: full ? mealsOf(ctx, sel, snacksPerDay) : [],
    shoppingList: full
      ? buildShoppingList(
          cooked.map((c) => ({ recipe: c.recipe, servings: c.servings })),
          ctx.products,
          new Map([...ctx.prices].map(([id, priceCents]) => [id, { priceCents }])),
        )
      : { lines: [], totalCents: cost, unpricedProductIds: [] },
  };
}

function mealsOf(ctx: PlanContext, sel: Selection, snacksPerDay: readonly number[]): PlannedMeal[] {
  const people = ctx.members.length;
  const snackServings = snacksPerDay.reduce((a, b) => a + b, 0);
  const meals: PlannedMeal[] = [];
  const add = (
    day: number,
    meal: PlannedMeal['meal'],
    recipeId: string,
    isLeftover: boolean,
    servings = people,
  ) =>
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
    add(d, 'snack', sel.snack[d]!, false, snackServings);
  }
  return meals;
}
