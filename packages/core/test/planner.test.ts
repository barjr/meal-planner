import {
  createRandom,
  DAYS,
  evaluatePlan,
  planWeek,
  PlannerError,
  swapOptions,
  type HouseholdMember,
  type PlannerInput,
  type Selection,
} from '../src/planner';
import { MEAL_TYPES } from '../src/types';
import { baseInput, couple, family, recipes } from './plannerFixtures';

const recipeById = new Map(recipes.map((r) => [r.id, r]));
const plan = (
  budgetCents: number,
  members: HouseholdMember[] = couple,
  extra: Partial<PlannerInput> = {},
) => planWeek({ ...baseInput, budgetCents, members, ...extra });

describe('planWeek: plan shape', () => {
  const result = plan(15000);

  it('fills every meal of every day', () => {
    for (const meal of MEAL_TYPES) expect(result.selection[meal]).toHaveLength(DAYS);
    expect(result.evaluation.meals).toHaveLength(DAYS * 4);
  });

  it('puts each recipe in a slot of its own meal type', () => {
    for (const meal of MEAL_TYPES) {
      for (const id of result.selection[meal]) {
        if (id !== null) expect(recipeById.get(id)!.mealType).toBe(meal);
      }
    }
  });

  it('never repeats a dinner when there are enough dinners', () => {
    expect(new Set(result.selection.dinner).size).toBe(DAYS);
  });

  it('only uses leftovers for lunches after the first day', () => {
    expect(result.selection.lunch[0]).not.toBeNull();
  });

  it('reports a shopping list whose total matches the plan cost', () => {
    expect(result.evaluation.shoppingList.totalCents).toBe(result.evaluation.costCents);
    expect(result.evaluation.shoppingList.unpricedProductIds).toEqual([]);
  });

  it('is reproducible for the same seed', () => {
    expect(plan(15000).selection).toEqual(result.selection);
  });
});

describe('planWeek: budget is a hard constraint', () => {
  it('stays within a comfortable budget', () => {
    const r = plan(15000);
    expect(r.evaluation.withinBudget).toBe(true);
    expect(r.evaluation.costCents).toBeLessThanOrEqual(15000);
    expect(r.warnings.join(' ')).not.toMatch(/over budget/);
  });

  it('stays within a budget set to the cost of a comfortable plan', () => {
    const full = plan(15000).evaluation.costCents;
    const r = plan(full);
    expect(r.evaluation.withinBudget).toBe(true);
    expect(r.evaluation.costCents).toBeLessThanOrEqual(full);
  });

  it('returns its best effort with a warning when no plan fits', () => {
    const r = plan(1000);
    expect(r.evaluation.withinBudget).toBe(false);
    expect(r.evaluation.budgetLeftCents).toBeLessThan(0);
    expect(r.warnings.join(' ')).toMatch(/over budget/);
  });

  it('never reports within budget while costing more than the budget (random households)', () => {
    const random = createRandom(42);
    for (let i = 0; i < 25; i++) {
      const members = Array.from({ length: 1 + Math.floor(random() * 4) }, (_, j) => ({
        name: `m${j}`,
        dailyCalories: 1200 + Math.round(random() * 1400),
        restrictions: random() < 0.2 ? (['vegetarian'] as const).slice() : [],
      }));
      const budget = 3000 + Math.round(random() * 20000);
      const r = planWeek({
        ...baseInput,
        budgetCents: budget,
        members,
        options: { seed: i, maxEvaluations: 3000 },
      });
      expect(r.evaluation.withinBudget).toBe(r.evaluation.costCents <= budget);
      expect(r.evaluation.shoppingList.totalCents).toBe(r.evaluation.costCents);
      expect(r.stats.finalScore).toBeLessThanOrEqual(r.stats.greedyScore + 1e-9);
    }
  });
});

describe('planWeek: calories', () => {
  it('gives everyone exactly one serving of every meal', () => {
    const r = plan(30000, family);
    for (const meal of r.evaluation.meals.filter((m) => m.meal !== 'snack')) {
      expect(meal.servings).toBe(family.length);
    }
  });

  it('sizes whole snack servings to each person, more for bigger targets', () => {
    const r = plan(30000, family);
    const [sam, alex, kid] = r.evaluation.members;
    for (const m of r.evaluation.members) expect(Number.isInteger(m.snacksPerDay)).toBe(true);
    expect(sam!.snacksPerDay).toBeGreaterThan(kid!.snacksPerDay);
    expect(sam!.plannedCalories).toBeGreaterThan(alex!.plannedCalories);
    const snackServings = r.evaluation.members.reduce((n, m) => n + m.snacksPerDay, 0);
    for (const meal of r.evaluation.meals.filter((m) => m.meal === 'snack')) {
      expect(meal.servings).toBe(snackServings);
    }
  });

  it('drops snacks before going over budget', () => {
    const roomy = plan(30000, couple);
    const snacks = roomy.evaluation.members.reduce((n, m) => n + m.snacksPerDay, 0);
    expect(snacks).toBeGreaterThan(0);
    const tight = evaluatePlan(
      { ...baseInput, budgetCents: roomy.evaluation.costCents - 1, members: couple },
      roomy.selection,
    );
    expect(tight.members.reduce((n, m) => n + m.snacksPerDay, 0)).toBeLessThan(snacks);
  });

  it('chooses meals that bring calories close to the target', () => {
    const r = plan(30000, couple);
    expect(r.evaluation.calorieError).toBeLessThan(0.25);
  });

  it('targets 90% of daily calories by default, leaving room for snacks', () => {
    const r = plan(30000, family);
    expect(r.evaluation.members[0]!.targetCalories).toBeCloseTo(2200 * 7 * 0.9);
  });

  it('warns when one serving each is far from a target, without shrinking portions', () => {
    const r = plan(30000, [{ name: 'Tiny', dailyCalories: 500, restrictions: [] }]);
    expect(r.evaluation.calorieError).toBeGreaterThan(0.5);
    expect(r.warnings.join(' ')).toMatch(/cover \d+% of Tiny's calorie target/);
    expect(r.evaluation.members[0]!.snacksPerDay).toBe(0);
    for (const meal of r.evaluation.meals.filter((m) => m.meal !== 'snack')) {
      expect(meal.servings).toBe(1);
    }
  });

  it('honours a custom calorie coverage', () => {
    const r = plan(30000, couple, { options: { calorieCoverage: 1 } });
    expect(r.evaluation.calorieTarget).toBe(2 * 2000 * 7);
  });
});

describe('planWeek: diets', () => {
  it('only uses recipes that suit every member', () => {
    const r = plan(30000, family);
    const used = [...r.selection.breakfast, ...r.selection.lunch, ...r.selection.dinner].filter(
      (x): x is string => x !== null,
    );
    for (const id of used) {
      const hasMeat = recipeById.get(id)!.ingredients.some((i) => i.productId === 'chicken');
      expect({ id, hasMeat }).toEqual({ id, hasMeat: false });
    }
    expect(r.excluded.filter((e) => e.reason === 'diet').map((e) => e.recipeId)).toEqual(
      expect.arrayContaining(['chicken-peppers', 'chicken-rice-lunch']),
    );
  });

  it('warns and allows repeats when a diet leaves fewer than seven dinners', () => {
    const r = plan(30000, [{ name: 'V', dailyCalories: 2000, restrictions: ['vegan'] }]);
    expect(r.warnings.join(' ')).toMatch(/dinner recipes fit/);
    expect(r.evaluation.repeats.dinner).toBeGreaterThan(0);
  });

  it('throws a clear error when a meal has no options at all', () => {
    expect(() =>
      plan(30000, [{ name: 'X', dailyCalories: 2000, restrictions: ['vegan', 'gluten-free'] }]),
    ).toThrow(/No breakfast recipes/);
  });
});

describe('planWeek: prices and staples', () => {
  it('excludes recipes with an unpriced ingredient', () => {
    const prices = new Map(baseInput.prices);
    prices.delete('saffron');
    const r = plan(30000, couple, { prices });
    expect(r.excluded).toContainEqual({ recipeId: 'saffron-rice', reason: 'unpriced' });
    expect(r.selection.dinner).not.toContain('saffron-rice');
  });

  it('treats owned staples as free and still allows recipes that use them', () => {
    const prices = new Map(baseInput.prices);
    prices.delete('saffron');
    const r = plan(30000, couple, { prices, ownedStaples: ['saffron', 'salt', 'oil'] });
    expect(r.excluded.map((e) => e.recipeId)).not.toContain('saffron-rice');
    for (const line of r.evaluation.shoppingList.lines.filter((l) => l.isStaple)) {
      expect(line.lineTotalCents).toBe(0);
    }
  });

  it('does not let non-staples be marked owned', () => {
    const r1 = plan(30000, couple);
    const r2 = plan(30000, couple, { ownedStaples: ['chicken'] });
    expect(r2.evaluation.costCents).toBe(r1.evaluation.costCents);
  });
});

describe('items on hand', () => {
  const input = { ...baseInput, budgetCents: 30000, members: couple };
  const { selection, evaluation } = planWeek(input);
  const line = (ev: typeof evaluation, id: string) =>
    ev.shoppingList.lines.find((l) => l.productId === id);
  const bought = evaluation.shoppingList.lines.find(
    (l) => !l.isStaple && (l.lineTotalCents ?? 0) > 0,
  )!;

  it('frees the whole cost of an item you already have', () => {
    const ev = evaluatePlan({ ...input, onHand: [bought.productId] }, selection);
    expect(ev.costCents).toBe(evaluation.costCents - bought.lineTotalCents!);
    expect(ev.budgetLeftCents).toBe(evaluation.budgetLeftCents + bought.lineTotalCents!);
    expect(ev.shoppingList.totalCents).toBe(
      evaluation.shoppingList.totalCents - bought.lineTotalCents!,
    );
  });

  it('keeps the item on the list at no cost, so it can be unmarked', () => {
    const ev = evaluatePlan({ ...input, onHand: [bought.productId] }, selection);
    expect(line(ev, bought.productId)).toMatchObject({
      packages: bought.packages,
      lineTotalCents: 0,
    });
  });

  it('works for any product, not just staples', () => {
    expect(bought.isStaple).toBe(false);
    const ev = evaluatePlan({ ...input, onHand: [bought.productId] }, selection);
    expect(ev.costCents).toBeLessThan(evaluation.costCents);
  });

  it('leaves everything else priced as before', () => {
    const ev = evaluatePlan({ ...input, onHand: [bought.productId] }, selection);
    for (const l of evaluation.shoppingList.lines) {
      if (l.productId === bought.productId) continue;
      expect(line(ev, l.productId)?.lineTotalCents).toBe(l.lineTotalCents);
    }
  });

  it('ignores ids that are not products', () => {
    const ev = evaluatePlan({ ...input, onHand: ['not-a-product'] }, selection);
    expect(ev.costCents).toBe(evaluation.costCents);
  });

  it('keeps recipes whose unpriced ingredient is on hand', () => {
    const prices = new Map(baseInput.prices);
    prices.delete('chicken');
    const without = plan(30000, couple, { prices });
    const withIt = plan(30000, couple, { prices, onHand: ['chicken'] });
    const excluded = (r: typeof without) => r.excluded.filter((e) => e.reason === 'unpriced');
    expect(excluded(without).length).toBeGreaterThan(0);
    expect(excluded(withIt)).toHaveLength(0);
  });

  it('lets swap options count on-hand items as free', () => {
    const slot = { day: 0, meal: 'dinner' as const };
    const before = swapOptions(input, selection, slot).find((o) => o.isCurrent)!;
    const after = swapOptions({ ...input, onHand: [bought.productId] }, selection, slot).find(
      (o) => o.isCurrent,
    )!;
    expect(after.budgetLeftCents).toBe(before.budgetLeftCents + bought.lineTotalCents!);
  });
});

describe('planWeek: leftovers', () => {
  it('cooks a double batch of a dinner that becomes the next lunch', () => {
    const r = plan(15000);
    const day = r.selection.lunch.findIndex((x) => x === null);
    if (day === -1) return; // no leftovers chosen this time
    const lunch = r.evaluation.meals.find((m) => m.day === day && m.meal === 'lunch')!;
    expect(lunch.isLeftover).toBe(true);
    expect(lunch.recipeId).toBe(r.selection.dinner[day - 1]);
    expect(r.evaluation.leftoverLunches).toBeGreaterThan(0);
  });

  it('can be turned off', () => {
    const r = plan(8000, couple, { options: { allowLeftoverLunches: false } });
    expect(r.selection.lunch).not.toContain(null);
  });
});

describe('planWeek: search', () => {
  it('local search improves on (or matches) the greedy plan', () => {
    const greedy = plan(9000, family, { options: { greedyOnly: true } });
    const full = plan(9000, family);
    expect(greedy.stats.evaluations).toBe(1);
    expect(full.evaluation.score).toBeLessThanOrEqual(greedy.evaluation.score);
  });

  it('stops at the evaluation cap', () => {
    const r = plan(9000, family, { options: { maxEvaluations: 200 } });
    // The cap is checked between moves, so it can overshoot by one slot's candidates.
    expect(r.stats.evaluations).toBeLessThan(260);
  });
});

describe('planWeek: input validation', () => {
  it.each([
    [0, couple, /Budget/],
    [10000, [], /at least one/],
    [10000, [{ name: 'Z', dailyCalories: 100, restrictions: [] }], /between 500/],
  ] as const)('rejects budget %p with members %j', (budget, members, message) => {
    expect(() => plan(budget, [...members])).toThrow(PlannerError);
    expect(() => plan(budget, [...members])).toThrow(message);
  });
});

describe('evaluatePlan', () => {
  const selection: Selection = {
    breakfast: Array(7).fill('oatmeal'),
    lunch: ['rice-beans', null, 'rice-beans', null, 'rice-beans', null, 'rice-beans'],
    snack: Array(7).fill('boiled-eggs'),
    dinner: [
      'beans-rice',
      'fried-rice',
      'chili',
      'frittata',
      'pasta-pomodoro',
      'spinach-pasta',
      'saffron-rice',
    ],
  };
  const input = { ...baseInput, budgetCents: 20000, members: couple };

  it('counts repeats and leftovers', () => {
    const ev = evaluatePlan(input, selection);
    expect(ev.repeats).toEqual({ breakfast: 6, lunch: 3, dinner: 0, snack: 6 });
    expect(ev.leftoverLunches).toBe(3);
  });

  it('buys staples once and whole packages', () => {
    const ev = evaluatePlan(input, selection);
    const salt = ev.shoppingList.lines.find((l) => l.productId === 'salt')!;
    expect(salt.packages).toBe(1);
    for (const line of ev.shoppingList.lines) expect(Number.isInteger(line.packages)).toBe(true);
  });

  it('cooks double for dinners followed by a leftover lunch', () => {
    // Day 4's pasta-pomodoro feeds day 5's lunch. Cheese is also used once each by
    // frittata and spinach-pasta, at 100 g per 4 servings in all three recipes.
    const ev = evaluatePlan(input, selection);
    const servings = ev.meals[0]!.servings;
    const cheese = ev.shoppingList.lines.find((l) => l.productId === 'cheese')!;
    expect(cheese.quantityUsed).toBeCloseTo(servings * 25 * (2 + 1 + 1));
  });

  it('counts only perishable leftovers as waste', () => {
    const ev = evaluatePlan(input, selection);
    const perishable = new Set(['produce', 'meat-seafood', 'dairy-eggs', 'bakery']);
    const expected = ev.shoppingList.lines
      .filter((l) => perishable.has(l.section) && !l.isStaple)
      .reduce((sum, l) => sum + l.leftoverFraction * (l.lineTotalCents ?? 0), 0);
    expect(ev.wasteCents).toBe(Math.round(expected));
  });

  it.each<[string, Partial<Selection>, RegExp]>([
    ['wrong length', { breakfast: ['oatmeal'] }, /Expected 7/],
    ['wrong meal type', { breakfast: Array(7).fill('rice-beans') }, /is a lunch/],
    ['leftovers on day 1', { lunch: [null, ...Array(6).fill('rice-beans')] }, /leftovers/],
    ['unknown recipe', { dinner: [...selection.dinner.slice(0, 6), 'nope'] }, /Unknown recipe/],
  ])('rejects %s', (_label, patch, message) => {
    expect(() => evaluatePlan(input, { ...selection, ...patch })).toThrow(message);
  });

  it('rejects a recipe that breaks a diet', () => {
    expect(() =>
      evaluatePlan(
        { ...input, members: family },
        { ...selection, dinner: [...selection.dinner.slice(0, 6), 'chicken-pasta'] },
      ),
    ).toThrow(/doesn't fit/);
  });
});

describe('swapOptions', () => {
  const base = plan(12000);
  const input = { ...baseInput, budgetCents: 12000, members: couple };
  const slot = { day: 2, meal: 'dinner' as const };
  const options = swapOptions(input, base.selection, slot);

  it('lists every eligible recipe for the slot, including the current one', () => {
    expect(options).toHaveLength(recipes.filter((r) => r.mealType === 'dinner').length);
    const current = options.find((o) => o.isCurrent)!;
    expect(current.recipeId).toBe(base.selection.dinner[2]);
    expect(current.scoreDelta).toBe(0);
  });

  it('shows running budget left and calories for each option', () => {
    for (const o of options) {
      const swapped = {
        ...base.selection,
        dinner: base.selection.dinner.map((d, i) => (i === 2 ? o.recipeId : d)),
      };
      const ev = evaluatePlan(input, swapped);
      expect(o.budgetLeftCents).toBe(ev.budgetLeftCents);
      expect(o.caloriesPlanned).toBeCloseTo(ev.caloriesPlanned);
    }
  });

  it('flags over-budget options instead of hiding them, and lists them last', () => {
    const tight = swapOptions(
      { ...input, budgetCents: base.evaluation.costCents },
      base.selection,
      slot,
    );
    const flags = tight.map((o) => o.overBudget);
    expect(flags).toEqual([...flags].sort((a, b) => Number(a) - Number(b)));
    expect(tight).toHaveLength(options.length);
  });

  it('flags exactly the options that cost more than the budget', () => {
    // Far too little money: even with no snacks the current plan is over budget.
    const budget = 1000;
    const tight = swapOptions({ ...input, budgetCents: budget }, base.selection, slot);
    for (const o of tight) expect(o.overBudget).toBe(o.costCents > budget);
    expect(tight.find((o) => o.isCurrent)!.overBudget).toBe(true);
  });

  it('offers recipes only, not leftovers, for lunch', () => {
    const lunch = swapOptions(input, base.selection, { day: 3, meal: 'lunch' });
    expect(lunch.every((o) => typeof o.recipeId === 'string')).toBe(true);
  });
});

describe('createRandom', () => {
  it('is deterministic and in [0, 1)', () => {
    const a = createRandom(7);
    const b = createRandom(7);
    for (let i = 0; i < 100; i++) {
      const x = a();
      expect(x).toBe(b());
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});

describe('planWeek: a new week leans away from the last one', () => {
  const idsOf = (sel: Selection) =>
    new Set(
      Object.values(sel)
        .flat()
        .filter((x) => x !== null),
    );
  const last = plan(15000);
  const lastIds = [...idsOf(last.selection)] as string[];
  const next = plan(15000, couple, { avoidRecipes: lastIds });

  it("reuses fewer of the last week's recipes", () => {
    const reused = (sel: Selection) =>
      Object.values(sel)
        .flat()
        .filter((id) => id !== null && lastIds.includes(id)).length;
    expect(reused(next.selection)).toBeLessThan(reused(last.selection) / 2);
  });

  it('still keeps to the budget and near the calorie target', () => {
    expect(next.evaluation.withinBudget).toBe(true);
    expect(next.evaluation.calorieError).toBeLessThan(last.evaluation.calorieError + 0.02);
  });

  it('only prefers: budget still wins over avoiding the cheapest recipes', () => {
    // At a tight budget the cheapest week is the only one that fits; avoiding its
    // recipes must not push the plan over.
    const tight = plan(9000);
    expect(tight.evaluation.withinBudget).toBe(true);
    const cheapest = [...idsOf(tight.selection)] as string[];
    const r = plan(9000, couple, { avoidRecipes: cheapest });
    expect(r.evaluation.withinBudget).toBe(true);
  });
});
