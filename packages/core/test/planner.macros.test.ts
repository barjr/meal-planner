import { dailyTargets } from '../src/goals';
import {
  DAYS,
  DEFAULT_OPTIONS,
  evaluatePlan,
  swapOptions,
  planWeek,
  PlannerError,
  type HouseholdMember,
  type Macros,
  type PlannerInput,
} from '../src/planner';
import type { Recipe } from '../src/types';
import { baseInput, couple, family, recipes as caloriesOnlyRecipes } from './plannerFixtures';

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
  // Captured from the planner before goals existed (commit 8e4ece8), on the calorie-only
  // fixtures, so plans for households without goals can't drift.
  it.each([
    [
      'couple',
      couple,
      15000,
      {
        breakfast: [
          'eggs-spinach',
          'cheese-toast',
          'eggs-spinach',
          'egg-toast',
          'egg-toast',
          'eggs-spinach',
          'egg-toast',
        ],
        lunch: [
          'rice-beans',
          null,
          'pasta-salad',
          'bean-soup',
          null,
          'chicken-rice-lunch',
          'grilled-cheese',
        ],
        dinner: [
          'chicken-pasta',
          'chicken-spinach',
          'beans-rice',
          'chili',
          'frittata',
          'fried-rice',
          'spinach-pasta',
        ],
        snack: [
          'boiled-eggs',
          'roasted-beans',
          'boiled-eggs',
          'roasted-beans',
          'boiled-eggs',
          'boiled-eggs',
          'boiled-eggs',
        ],
      },
      22.259523809523813,
    ],
    [
      'family',
      family,
      9000,
      {
        breakfast: [
          'egg-toast',
          'oatmeal',
          'eggs-spinach',
          'oatmeal',
          'cheese-toast',
          'cheese-toast',
          'egg-toast',
        ],
        lunch: [
          'rice-beans',
          null,
          'rice-beans',
          'pasta-salad',
          'grilled-cheese',
          'bean-soup',
          null,
        ],
        dinner: [
          'saffron-rice',
          'beans-rice',
          'pasta-pomodoro',
          'spinach-pasta',
          'chili',
          'fried-rice',
          'frittata',
        ],
        snack: [
          'cheese-crackers',
          'cheese-crackers',
          'roasted-beans',
          'roasted-beans',
          'roasted-beans',
          'roasted-beans',
          'roasted-beans',
        ],
      },
      44.7891975308642,
    ],
  ] as const)(
    'plans the %s exactly as before goals existed',
    (_, members, budgetCents, selection, score) => {
      const result = planWeek({ ...baseInput, budgetCents, members: [...members] });
      expect(result.selection).toEqual(selection);
      expect(result.evaluation.score).toBeCloseTo(score, 9);
    },
  );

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
    // A budget below what the protein-rich plan costs, but above the cheapest plan.
    const rich = on.evaluation.costCents;
    const cheapest = planWeek(
      input([cutter], { options: { weights: { macroPerPct: 0, spendPerPct: 50 } } }),
    ).evaluation.costCents;
    expect(cheapest).toBeLessThan(rich);
    const budgetCents = Math.floor((cheapest + rich) / 2);
    const tight = planWeek(input([cutter], { budgetCents }));
    expect(tight.evaluation.withinBudget).toBe(true);
    expect(tight.evaluation.costCents).toBeLessThanOrEqual(budgetCents);
  });

  it('caps each macro miss, so a tiny target cannot swamp the score', () => {
    const tiny: HouseholdMember = {
      ...cutter,
      goal: { goal: 'cutting', overrides: { fatG: 1, carbsG: 1 } },
    };
    const ev = planWeek(input([tiny])).evaluation;
    // Two macros miss by far more than 100%, but each counts as 100% at most.
    expect(ev.macroError!).toBeLessThanOrEqual(1);
    // And the budget still holds when it's tight.
    const budgetCents = Math.floor(ev.costCents * 0.9);
    const tight = planWeek(input([tiny], { budgetCents }));
    expect(tight.evaluation.costCents).toBeLessThanOrEqual(budgetCents);
  });
});

describe('swapOptions with goals', () => {
  it("reports each option's protein and macro error, matching a full evaluation", () => {
    const req = input([cutter]);
    const { selection } = planWeek(req);
    const options = swapOptions(req, selection, { day: 2, meal: 'dinner' });
    expect(options.length).toBeGreaterThan(1);
    for (const o of options) {
      const next = {
        ...selection,
        dinner: selection.dinner.map((d, i) => (i === 2 ? o.recipeId : d)),
      };
      const ev = evaluatePlan(req, next);
      expect(o.proteinPlanned).toBe(Math.round(ev.macrosPlanned.proteinG));
      expect(o.macroError).toBeCloseTo(ev.macroError!);
    }
  });

  it('has no macro error without goals', () => {
    const req = input(couple);
    const options = swapOptions(req, planWeek(req).selection, { day: 0, meal: 'lunch' });
    expect(options.every((o) => o.macroError === null)).toBe(true);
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

describe('planWeek: targets that do not add up', () => {
  it('warns when hand-set macros disagree with the calorie target', () => {
    const result = planWeek(
      input([
        {
          name: 'Ana',
          dailyCalories: 2000,
          restrictions: [],
          goal: { goal: 'maintenance', overrides: { proteinG: 300, carbsG: 300, fatG: 100 } },
        },
      ]),
    );
    expect(result.warnings).toContain(
      "Ana's protein, carbs and fat add up to 3,300 calories, but their calorie target is 2,000.",
    );
  });

  it('stays quiet when they agree', () => {
    const result = planWeek(input([cutter]));
    expect(result.warnings.some((w) => /add up to/.test(w))).toBe(false);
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
