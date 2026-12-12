import { suitsHousehold, type DietTag } from '../diet';
import { BODY_WEIGHT_LB, dailyTargets, isGoal, macroCalories, type DailyTargets } from '../goals';
import type { MealType, Recipe } from '../types';
import { MEAL_TYPES } from '../types';
import { evaluate, type PlanContext } from './evaluate';
import { createRandom, shuffle } from './random';
import {
  DAYS,
  PlannerError,
  type ExcludedRecipe,
  type PlanEvaluation,
  type PlannerInput,
  type PlannerOptions,
  type PlanResult,
  type Selection,
  type SlotRef,
  type SwapOption,
} from './types';

export const DEFAULT_OPTIONS: PlannerOptions = {
  calorieCoverage: 0.9,
  maxSnacksPerDay: 3,
  allowLeftoverLunches: true,
  seed: 1,
  greedyOnly: false,
  restarts: 6,
  maxEvaluations: 25_000,
  weights: {
    overBudgetPerDollar: 1000,
    caloriePerPct: 3,
    macroPerPct: 2,
    wastePerDollar: 1,
    spendPerPct: 0.2,
    breakfastRepeat: 1.5,
    lunchRepeat: 2,
    dinnerRepeat: 25,
    leftoverLunch: 0.5,
    snackRepeat: 0.5,
    previousWeek: 4,
  },
};

interface Prepared {
  ctx: PlanContext;
  byMeal: Record<MealType, Recipe[]>;
  excluded: ExcludedRecipe[];
  warnings: string[];
}

function prepare(input: PlannerInput): Prepared {
  if (!(input.budgetCents > 0)) throw new PlannerError('Budget must be greater than zero.');
  if (input.members.length === 0) throw new PlannerError('Add at least one household member.');
  for (const m of input.members) {
    if (!(m.dailyCalories >= 500 && m.dailyCalories <= 6000)) {
      throw new PlannerError(`${m.name}'s daily calories must be between 500 and 6,000.`);
    }
    if (m.goal) validateGoal(m);
  }
  const options: PlannerOptions = {
    ...DEFAULT_OPTIONS,
    ...input.options,
    weights: { ...DEFAULT_OPTIONS.weights, ...input.options?.weights },
  };

  const restrictions = [...new Set(input.members.flatMap((m) => m.restrictions))] as DietTag[];
  const excluded: ExcludedRecipe[] = [];
  const byMeal: Record<MealType, Recipe[]> = { breakfast: [], lunch: [], dinner: [], snack: [] };
  for (const recipe of input.recipes) {
    if (!suitsHousehold(recipe, input.products, restrictions)) {
      excluded.push({ recipeId: recipe.id, reason: 'diet' });
    } else if (
      recipe.ingredients.some(
        (i) =>
          !input.prices.has(i.productId) &&
          !input.ownedStaples?.includes(i.productId) &&
          !input.onHand?.includes(i.productId),
      )
    ) {
      excluded.push({ recipeId: recipe.id, reason: 'unpriced' });
    } else {
      byMeal[recipe.mealType].push(recipe);
    }
  }

  // A week of targets: daily x 7 days x the share the plan covers.
  const week = DAYS * options.calorieCoverage;
  const daily: Array<DailyTargets | null> = input.members.map((m) =>
    m.goal ? dailyTargets(m.dailyCalories, m.goal) : null,
  );

  const warnings: string[] = [];
  input.members.forEach((m, i) => {
    // Numbers set by hand (or a heavy body weight) can disagree with the calorie target.
    const t = daily[i];
    if (!t) return;
    const share = macroCalories(t) / t.calories;
    if (share < 0.9 || share > 1.1) {
      warnings.push(
        `${m.name}'s protein, carbs and fat add up to ${Math.round(macroCalories(t)).toLocaleString('en-US')} calories, but their calorie target is ${t.calories.toLocaleString('en-US')}.`,
      );
    }
  });
  for (const meal of MEAL_TYPES) {
    if (byMeal[meal].length === 0) {
      throw new PlannerError(
        `No ${meal} recipes fit this household's diets and the store's prices.`,
      );
    }
  }
  if (byMeal.dinner.length < DAYS) {
    warnings.push(
      `Only ${byMeal.dinner.length} dinner recipes fit this household, so some dinners repeat.`,
    );
  }

  return {
    ctx: {
      recipes: new Map(input.recipes.map((r) => [r.id, r])),
      products: input.products,
      prices: withOwnedProducts(input),
      members: input.members,
      targets: daily.map((d, i) => (d?.calories ?? input.members[i]!.dailyCalories) * week),
      dailyTargets: daily,
      macroTargets: daily.map((d) =>
        d ? { proteinG: d.proteinG * week, carbsG: d.carbsG * week, fatG: d.fatG * week } : null,
      ),
      budgetCents: input.budgetCents,
      options,
      avoid: new Set(input.avoidRecipes ?? []),
    },
    byMeal,
    excluded,
    warnings,
  };
}

function validateGoal(m: PlannerInput['members'][number]): void {
  const g = m.goal!;
  if (!isGoal(g.goal)) throw new PlannerError(`${m.name}'s goal "${String(g.goal)}" isn't known.`);
  if (
    g.bodyWeightLb !== undefined &&
    !(g.bodyWeightLb >= BODY_WEIGHT_LB.min && g.bodyWeightLb <= BODY_WEIGHT_LB.max)
  ) {
    throw new PlannerError(
      `${m.name}'s body weight must be between ${BODY_WEIGHT_LB.min} and ${BODY_WEIGHT_LB.max} lb.`,
    );
  }
  const o = g.overrides ?? {};
  if (o.calories !== undefined && !(o.calories >= 500 && o.calories <= 6000)) {
    throw new PlannerError(`${m.name}'s calorie target must be between 500 and 6,000.`);
  }
  for (const [key, label] of [
    ['proteinG', 'protein'],
    ['carbsG', 'carbs'],
    ['fatG', 'fat'],
  ] as const) {
    const v = o[key];
    if (v !== undefined && !(v >= 0 && v <= 1000)) {
      throw new PlannerError(`${m.name}'s ${label} target must be between 0 and 1,000 g.`);
    }
  }
}

/**
 * Prices with what the household already has set to zero: owned staples (staples only)
 * and anything marked on hand this week (any product).
 */
function withOwnedProducts(input: PlannerInput): ReadonlyMap<string, number> {
  if (!input.ownedStaples?.length && !input.onHand?.length) return input.prices;
  const prices = new Map(input.prices);
  for (const id of input.ownedStaples ?? []) {
    if (input.products.get(id)?.isStaple) prices.set(id, 0);
  }
  for (const id of input.onHand ?? []) {
    if (input.products.has(id)) prices.set(id, 0);
  }
  return prices;
}

/** Candidate recipes for a slot. Lunch slots after day 0 may also be leftovers (null). */
function candidatesFor(p: Prepared, slot: SlotRef): Array<string | null> {
  const ids: Array<string | null> = p.byMeal[slot.meal].map((r) => r.id);
  if (slot.meal === 'lunch' && slot.day > 0 && p.ctx.options.allowLeftoverLunches) ids.push(null);
  return ids;
}

function withSlot(sel: Selection, slot: SlotRef, id: string | null): Selection {
  const next: Selection = {
    breakfast: [...sel.breakfast],
    lunch: [...sel.lunch],
    dinner: [...sel.dinner],
    snack: [...sel.snack],
  };
  if (slot.meal === 'lunch') next.lunch[slot.day] = id;
  else next[slot.meal][slot.day] = id!;
  return next;
}

/** Leftover lunches need the previous dinner; dinners must differ when there are enough. */
function isAllowed(p: Prepared, sel: Selection, slot: SlotRef, id: string | null): boolean {
  if (id === null) return slot.meal === 'lunch' && slot.day > 0;
  if (slot.meal === 'dinner' && p.byMeal.dinner.length >= DAYS) {
    return !sel.dinner.some((d, i) => i !== slot.day && d === id);
  }
  return true;
}

const ALL_SLOTS: SlotRef[] = Array.from({ length: DAYS }, (_, day) =>
  MEAL_TYPES.map((meal) => ({ day, meal })),
).flat();

/**
 * Greedy construction. Fills dinners first (the tightest constraint), then lunches,
 * breakfasts and snacks. Each slot gets the recipe with the lowest marginal cost per
 * calorie given what's already planned, so ingredients already being bought make
 * recipes that share them look cheap. Penalties discourage repeats.
 */
function greedy(p: Prepared): Selection {
  const { ctx } = p;
  const w = ctx.options.weights;
  // Everyone eats one serving, so each meal is cooked for the whole household.
  const servings = ctx.members.length;

  const used = new Map<string, number>();
  const costOf = (extra: Map<string, number>) => {
    let cost = 0;
    for (const [id, q] of extra) {
      const product = ctx.products.get(id)!;
      const price = ctx.prices.get(id)!;
      cost += product.isStaple ? price : Math.ceil(q / product.packageSize - 1e-9) * price;
    }
    return cost;
  };
  const addTo = (map: Map<string, number>, recipe: Recipe, batches: number) => {
    for (const ing of recipe.ingredients) {
      map.set(
        ing.productId,
        (map.get(ing.productId) ?? 0) + (ing.quantity * servings * batches) / recipe.servings,
      );
    }
  };
  const marginal = (recipe: Recipe, batches: number) => {
    const touched = new Map<string, number>();
    for (const ing of recipe.ingredients) touched.set(ing.productId, used.get(ing.productId) ?? 0);
    const before = costOf(touched);
    const after = new Map(touched);
    addTo(after, recipe, batches);
    return costOf(after) - before;
  };

  const sel: Selection = {
    breakfast: Array(DAYS).fill(''),
    lunch: Array(DAYS).fill(''),
    dinner: Array(DAYS).fill(''),
    snack: Array(DAYS).fill(''),
  };
  const recipeOf = (id: string) => ctx.recipes.get(id)!;

  for (const meal of ['dinner', 'lunch', 'breakfast', 'snack'] as const) {
    for (let day = 0; day < DAYS; day++) {
      const slot = { day, meal };
      let bestId: string | null | undefined;
      let bestScore = Infinity;
      for (const id of candidatesFor(p, slot)) {
        if (!isAllowed(p, sel, slot, id)) continue;
        let score: number;
        if (id === null) {
          const dinner = recipeOf(sel.dinner[day - 1]!);
          score = marginal(dinner, 1) / 100 / (dinner.nutrition.calories / 500) + w.leftoverLunch;
        } else {
          const recipe = recipeOf(id);
          const repeats = (sel[meal] as Array<string | null>).filter((x) => x === id).length;
          const repeatWeight = {
            breakfast: w.breakfastRepeat,
            lunch: w.lunchRepeat,
            dinner: w.dinnerRepeat,
            snack: w.snackRepeat,
          }[meal];
          score =
            marginal(recipe, 1) / 100 / (recipe.nutrition.calories / 500) +
            repeats * repeatWeight +
            (ctx.avoid.has(id) ? w.previousWeek : 0);
        }
        if (score < bestScore) {
          bestScore = score;
          bestId = id;
        }
      }
      if (bestId === undefined) throw new PlannerError(`Couldn't fill ${meal} on day ${day + 1}.`);
      if (bestId === null) {
        sel.lunch[day] = null;
        addTo(used, recipeOf(sel.dinner[day - 1]!), 1);
      } else {
        (sel[meal] as Array<string | null>)[day] = bestId;
        addTo(used, recipeOf(bestId), 1);
      }
    }
  }
  return sel;
}

/**
 * Local search: visit slots in random order and move each to its best alternative
 * recipe (or to/from leftovers), keeping any change that lowers the score. Repeats
 * until no single change helps or the evaluation budget runs out.
 */
function localSearch(
  p: Prepared,
  start: Selection,
  random: () => number,
  counter: { evaluations: number },
): { sel: Selection; ev: PlanEvaluation } {
  let sel = start;
  let ev = evaluate(p.ctx, sel);
  counter.evaluations++;
  let improved = true;
  while (improved && counter.evaluations < p.ctx.options.maxEvaluations) {
    improved = false;
    for (const slot of shuffle([...ALL_SLOTS], random)) {
      const current = slot.meal === 'lunch' ? sel.lunch[slot.day] : sel[slot.meal][slot.day];
      let bestSel: Selection | null = null;
      let bestEv = ev;
      for (const id of candidatesFor(p, slot)) {
        if (id === current || !isAllowed(p, sel, slot, id)) continue;
        const next = withSlot(sel, slot, id);
        const nextEv = evaluate(p.ctx, next);
        counter.evaluations++;
        if (nextEv.score < bestEv.score - 1e-9) {
          bestSel = next;
          bestEv = nextEv;
        }
      }
      if (bestSel) {
        sel = bestSel;
        ev = bestEv;
        improved = true;
      }
      if (counter.evaluations >= p.ctx.options.maxEvaluations) break;
    }

    // Block moves: replace every occurrence of one breakfast, lunch or snack with another.
    // Single-slot moves can't drop a product whose package several meals share, so
    // on tight budgets they stall; consolidating a recipe can free whole packages.
    for (const meal of ['breakfast', 'lunch', 'snack'] as const) {
      const ids = sel[meal] as Array<string | null>;
      for (const from of new Set(ids.filter((x): x is string => x !== null))) {
        let bestSel: Selection | null = null;
        let bestEv = ev;
        for (const to of p.byMeal[meal]) {
          if (to.id === from) continue;
          const next: Selection = { ...sel, [meal]: ids.map((x) => (x === from ? to.id : x)) };
          const nextEv = evaluate(p.ctx, next);
          counter.evaluations++;
          if (nextEv.score < bestEv.score - 1e-9) {
            bestSel = next;
            bestEv = nextEv;
          }
        }
        if (bestSel) {
          sel = bestSel;
          ev = bestEv;
          improved = true;
          break;
        }
      }
    }
  }
  return { sel, ev };
}

/** Randomly change a few slots to escape a local optimum. */
function perturb(p: Prepared, sel: Selection, random: () => number, changes = 3): Selection {
  let next = sel;
  for (let i = 0; i < changes; i++) {
    const slot = ALL_SLOTS[Math.floor(random() * ALL_SLOTS.length)]!;
    const options = candidatesFor(p, slot).filter((id) => isAllowed(p, next, slot, id));
    if (options.length)
      next = withSlot(next, slot, options[Math.floor(random() * options.length)]!);
  }
  return next;
}

/**
 * Plan a week of meals. Everyone eats one serving of each meal. Budget is a hard
 * constraint (heavily penalised), calories are a target met by choosing recipes, and
 * waste, variety and leftovers are preferences. See docs/planner.md for the approach and trade-offs.
 */
export function planWeek(input: PlannerInput): PlanResult {
  const started = Date.now();
  const p = prepare(input);
  const random = createRandom(p.ctx.options.seed);
  const counter = { evaluations: 0 };

  const initial = greedy(p);
  const greedyEv = evaluate(p.ctx, initial);
  counter.evaluations++;

  let best = { sel: initial, ev: greedyEv };
  if (!p.ctx.options.greedyOnly) {
    best = localSearch(p, initial, random, counter);
    for (
      let i = 0;
      i < p.ctx.options.restarts && counter.evaluations < p.ctx.options.maxEvaluations;
      i++
    ) {
      const candidate = localSearch(
        p,
        perturb(p, best.sel, random, 2 + Math.floor(random() * 4)),
        random,
        counter,
      );
      if (candidate.ev.score < best.ev.score) best = candidate;
    }
  }

  const evaluation = evaluate(p.ctx, best.sel, true);
  const warnings = [...p.warnings];
  if (!evaluation.withinBudget) {
    warnings.push(
      `The cheapest plan found is $${(-evaluation.budgetLeftCents / 100).toFixed(2)} over budget.`,
    );
  }
  for (const m of evaluation.members) {
    const share = m.plannedCalories / m.targetCalories;
    if (share < 0.85 || share > 1.15) {
      warnings.push(
        `Meals and snacks cover ${Math.round(share * 100)}% of ${m.name}'s calorie target.`,
      );
    }
    // Protein is the macro that matters most for cutting and bulking, so it gets a warning.
    if (m.targetMacros && m.targetMacros.proteinG > 0) {
      const protein = m.plannedMacros.proteinG / m.targetMacros.proteinG;
      if (protein < 0.85) {
        warnings.push(
          `Meals and snacks cover ${Math.round(protein * 100)}% of ${m.name}'s protein target.`,
        );
      }
    }
  }

  return {
    selection: best.sel,
    evaluation,
    excluded: p.excluded,
    warnings,
    stats: {
      evaluations: counter.evaluations,
      greedyScore: greedyEv.score,
      finalScore: evaluation.score,
      elapsedMs: Date.now() - started,
    },
  };
}

/**
 * Score an existing selection, for example after the user has made swaps. An
 * expensive swap shows up as over budget.
 */
export function evaluatePlan(input: PlannerInput, selection: Selection): PlanEvaluation {
  const p = prepare(input);
  validateSelection(p, selection);
  return evaluate(p.ctx, selection, true);
}

/**
 * Every recipe that could fill a slot, with the plan's cost, budget left and
 * calories if it were chosen. Over-budget
 * options are flagged, not hidden.
 */
export function swapOptions(
  input: PlannerInput,
  selection: Selection,
  slot: SlotRef,
): SwapOption[] {
  const p = prepare(input);
  validateSelection(p, selection);
  const base = evaluate(p.ctx, selection, false);
  const current =
    slot.meal === 'lunch' ? selection.lunch[slot.day] : selection[slot.meal][slot.day];

  return candidatesFor(p, slot)
    .filter((id) => id !== null)
    .map((id) => {
      const ev = id === current ? base : evaluate(p.ctx, withSlot(selection, slot, id), false);
      return {
        recipeId: id,
        name: p.ctx.recipes.get(id)!.name,
        costCents: ev.costCents,
        budgetLeftCents: ev.budgetLeftCents,
        overBudget: !ev.withinBudget,
        caloriesPlanned: ev.caloriesPlanned,
        proteinPlanned: Math.round(ev.macrosPlanned.proteinG),
        macroError: ev.macroError,
        scoreDelta: ev.score - base.score,
        isCurrent: id === current,
      };
    })
    .sort((a, b) => Number(a.overBudget) - Number(b.overBudget) || a.scoreDelta - b.scoreDelta);
}

function validateSelection(p: Prepared, sel: Selection): void {
  for (const meal of MEAL_TYPES) {
    const ids = sel[meal] as Array<string | null>;
    if (ids.length !== DAYS)
      throw new PlannerError(`Expected ${DAYS} ${meal}s, got ${ids.length}.`);
    ids.forEach((id, day) => {
      if (id === null) {
        if (meal !== 'lunch' || day === 0)
          throw new PlannerError(`Only lunches after day 1 can be leftovers.`);
        return;
      }
      const recipe = p.ctx.recipes.get(id);
      if (!recipe) throw new PlannerError(`Unknown recipe "${id}".`);
      if (recipe.mealType !== meal)
        throw new PlannerError(`"${id}" is a ${recipe.mealType}, not a ${meal}.`);
      if (!p.byMeal[meal].includes(recipe)) {
        throw new PlannerError(
          `"${id}" doesn't fit this household's diets or isn't priced at this store.`,
        );
      }
    });
  }
}
