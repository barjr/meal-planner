import { dailyTargets } from '../src/goals';
import {
  DAYS,
  DEFAULT_OPTIONS,
  evaluatePlan,
  planWeek,
  PlannerError,
  type HouseholdMember,
  type Macros,
  type PlannerInput,
} from '../src/planner';
import type { Recipe } from '../src/types';
import { baseInput, couple, recipes as caloriesOnlyRecipes } from './plannerFixtures';

/**
 * The shared fixtures carry calories only. Give them macros: recipes with chicken or eggs
 * get 40% of calories from protein, the rest 12%, so the planner has a real choice.
 */
const isProteinRich = (r: Recipe) =>
  r.ingredients.some((i) => i.productId === 'chicken' || i.productId === 'eggs');
const recipes: Recipe[] = caloriesOnlyRecipes.map((r) => {
  const c = r.nutrition.calories;
  const [p, carb, fat] = isProteinRich(r) ? [0.4, 0.3, 0.3] : [0.12, 0.6, 0.28];
  return {
    ...r,
    nutrition: { calories: c, proteinG: (c * p) / 4, carbsG: (c * carb) / 4, fatG: (c * fat) / 9 },
  };
});
const byId = new Map(recipes.map((r) => [r.id, r]));

const input = (members: HouseholdMember[], extra: Partial<PlannerInput> = {}): PlannerInput => ({
  ...baseInput,
  recipes,
  budgetCents: 15000,
  members,
  ...extra,
});
const week = DAYS * DEFAULT_OPTIONS.calorieCoverage;

const cutter: HouseholdMember = {
  name: 'Sam',
  dailyCalories: 2400,
  restrictions: [],
  goal: { goal: 'cutting', bodyWeightLb: 200 },
};

describe('planWeek without goals', () => {
  it('plans for calories only and reports no macro targets', () => {
    const ev = planWeek(input(couple)).evaluation;
    expect(ev.macroError).toBeNull();
    for (const m of ev.members) {
      expect(m.goal).toBeNull();
      expect(m.dailyTargets).toBeNull();
      expect(m.targetMacros).toBeNull();
    }
  });

  it('is unaffected by the macro weight', () => {
    const a = planWeek(input(couple, { options: { weights: { macroPerPct: 0 } } }));
    const b = planWeek(input(couple, { options: { weights: { macroPerPct: 50 } } }));
    expect(b.selection).toEqual(a.selection);
    expect(b.evaluation.score).toBe(a.evaluation.score);
  });

  it('still reports the macros planned, so the app can show them', () => {
    const ev = planWeek(input(couple)).evaluation;
    expect(ev.macrosPlanned.proteinG).toBeGreaterThan(0);
    expect(ev.members[0]!.plannedMacros.carbsG).toBeGreaterThan(0);
  });
});

describe('planWeek: goals set calorie targets', () => {
  it.each([
    ['maintenance', 2000],
    ['cutting', 1600],
    ['bulking', 2200],
  ] as const)('%s plans for %p calories a day', (goal, daily) => {
    const ev = planWeek(
      input([{ name: 'A', dailyCalories: 2000, restrictions: [], goal: { goal } }]),
    ).evaluation;
    expect(ev.members[0]!.targetCalories).toBeCloseTo(daily * week);
    expect(ev.members[0]!.goal).toBe(goal);
    expect(ev.members[0]!.dailyTargets).toEqual(dailyTargets(2000, { goal }));
  });

  it('honours a calorie override', () => {
    const ev = planWeek(
      input([
        {
          name: 'A',
          dailyCalories: 2000,
          restrictions: [],
          goal: { goal: 'cutting', overrides: { calories: 1750 } },
        },
      ]),
    ).evaluation;
    expect(ev.members[0]!.targetCalories).toBeCloseTo(1750 * week);
  });

  it('gives weekly macro targets as daily targets x 7 x coverage', () => {
    const ev = planWeek(input([cutter])).evaluation;
    const daily = dailyTargets(2400, cutter.goal!);
    expect(ev.members[0]!.targetMacros).toEqual({
      proteinG: daily.proteinG * week,
      carbsG: daily.carbsG * week,
      fatG: daily.fatG * week,
    });
  });
});

describe('planWeek: macros planned', () => {
  it("adds up each person's meals and snacks", () => {
    const result = planWeek(input([cutter, { ...couple[0]!, name: 'Kim' }]));
    const ev = result.evaluation;
    const perServing = (key: keyof Macros) => {
      // Every person eats one serving of each breakfast, lunch and dinner...
      let meals = 0;
      let snacks = 0;
      for (const m of ev.meals) {
        const r = byId.get(m.recipeId)!;
        const g =
          key === 'proteinG'
            ? r.nutrition.proteinG
            : key === 'carbsG'
              ? r.nutrition.carbsG
              : r.nutrition.fatG;
        if (m.meal === 'snack') snacks += g;
        else meals += g;
      }
      return { meals, snacks };
    };
    for (const key of ['proteinG', 'carbsG', 'fatG'] as const) {
      const { meals, snacks } = perServing(key);
      ev.members.forEach((m) => {
        // ...plus their own number of snack servings each day.
        expect(m.plannedMacros[key]).toBeCloseTo(meals + m.snacksPerDay * snacks);
      });
      expect(ev.macrosPlanned[key]).toBeCloseTo(
        ev.members.reduce((s, m) => s + m.plannedMacros[key], 0),
      );
    }
  });

  it('scores macro error as the mean relative miss of protein, carbs and fat', () => {
    const ev = planWeek(input([cutter])).evaluation;
    const m = ev.members[0]!;
    const t = m.targetMacros!;
    const expected =
      (Math.abs(m.plannedMacros.proteinG - t.proteinG) / t.proteinG +
        Math.abs(m.plannedMacros.carbsG - t.carbsG) / t.carbsG +
        Math.abs(m.plannedMacros.fatG - t.fatG) / t.fatG) /
      3;
    expect(ev.macroError).toBeCloseTo(expected);
  });

  it('averages macro error over only the people with a goal', () => {
    const selection = planWeek(input([cutter])).selection;
    const mixed = evaluatePlan(input([cutter, { ...couple[0]!, name: 'Kim' }]), selection);
    const [sam, kim] = mixed.members;
    expect(kim!.targetMacros).toBeNull();
    const t = sam!.targetMacros!;
    const p = sam!.plannedMacros;
    expect(mixed.macroError).toBeCloseTo(
      (Math.abs(p.proteinG - t.proteinG) / t.proteinG +
        Math.abs(p.carbsG - t.carbsG) / t.carbsG +
        Math.abs(p.fatG - t.fatG) / t.fatG) /
        3,
    );
  });

  it('skips a macro whose target is set to 0 g', () => {
    const ev = planWeek(
      input([
        {
          name: 'A',
          dailyCalories: 2000,
          restrictions: [],
          goal: { goal: 'maintenance', overrides: { carbsG: 0, fatG: 0, proteinG: 100 } },
        },
      ]),
    ).evaluation;
    expect(Number.isFinite(ev.macroError)).toBe(true);
    const m = ev.members[0]!;
    expect(ev.macroError).toBeCloseTo(
      Math.abs(m.plannedMacros.proteinG - m.targetMacros!.proteinG) / m.targetMacros!.proteinG,
    );
  });
});

describe('planWeek: the macro weight steers recipe choice', () => {
  const off = planWeek(input([cutter], { options: { weights: { macroPerPct: 0 } } }));
  const on = planWeek(input([cutter]));

  it('picks more protein for someone cutting', () => {
    expect(on.evaluation.members[0]!.plannedMacros.proteinG).toBeGreaterThan(
      off.evaluation.members[0]!.plannedMacros.proteinG,
    );
  });

  it('lowers the macro error', () => {
    expect(on.evaluation.macroError!).toBeLessThan(off.evaluation.macroError!);
  });

  it('chooses more protein-rich recipes', () => {
    const rich = (sel: typeof on.selection) =>
      [...sel.breakfast, ...sel.lunch, ...sel.dinner, ...sel.snack].filter(
        (id) => id !== null && isProteinRich(byId.get(id)!),
      ).length;
    expect(rich(on.selection)).toBeGreaterThan(rich(off.selection));
  });

  it('never trades the budget for macros', () => {
    // Find the cheapest plan's cost, then ask for macros on exactly that budget.
    const cheap = planWeek(input([cutter], { budgetCents: 100_000 }));
    const tight = planWeek(input([cutter], { budgetCents: cheap.evaluation.costCents }));
    expect(tight.evaluation.withinBudget).toBe(true);
  });
});

describe('planWeek: protein warning', () => {
  it('warns when protein falls well short of the target', () => {
    const lowProtein = recipes.filter((r) => !isProteinRich(r));
    const result = planWeek(input([cutter], { recipes: lowProtein }));
    expect(result.warnings.some((w) => /protein target/.test(w) && w.includes('Sam'))).toBe(true);
  });

  it('does not warn about protein for people without a goal', () => {
    const lowProtein = recipes.filter((r) => !isProteinRich(r));
    const result = planWeek(input(couple, { recipes: lowProtein }));
    expect(result.warnings.some((w) => /protein/.test(w))).toBe(false);
  });
});

describe('planWeek: goal validation', () => {
  const withGoal = (goal: HouseholdMember['goal']) =>
    planWeek(input([{ name: 'A', dailyCalories: 2000, restrictions: [], goal }]));

  it.each([
    [{ goal: 'shredding' }, /goal "shredding"/],
    [{ goal: 'cutting', bodyWeightLb: 20 }, /body weight/],
    [{ goal: 'cutting', bodyWeightLb: 900 }, /body weight/],
    [{ goal: 'bulking', overrides: { calories: 9000 } }, /calorie target/],
    [{ goal: 'bulking', overrides: { proteinG: -1 } }, /protein target/],
    [{ goal: 'bulking', overrides: { fatG: 5000 } }, /fat target/],
  ])('rejects %j', (goal, message) => {
    expect(() => withGoal(goal as HouseholdMember['goal'])).toThrow(PlannerError);
    expect(() => withGoal(goal as HouseholdMember['goal'])).toThrow(message);
  });
});
