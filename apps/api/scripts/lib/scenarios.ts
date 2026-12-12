/**
 * Random households and budgets shared by the benchmark scripts, so every script
 * measures the same 300 weeks and results can be compared across scripts.
 */
import {
  createRandom,
  GOALS,
  type DietTag,
  type Goal,
  type HouseholdMember,
} from '@meal-planner/core';

/** Seed for the household generator. Changing it changes every published number. */
export const SCENARIO_SEED = 2026;
/** Assumed already in every kitchen; other staples are bought. */
export const OWNED_STAPLES = ['salt', 'black-pepper', 'olive-oil'];

export interface Scenario {
  members: HouseholdMember[];
  /** Which members are children, by position in `members`. */
  children: boolean[];
  budgetCents: number;
  /** Budget per 2,000-calorie person, in dollars, before rounding. */
  perPerson: number;
}

/**
 * 1–5 people; adults 1,800–2,600 and children 1,200–1,800 calories a day; about 30%
 * of people with one dietary restriction; $35–85 a week per 2,000-calorie person.
 */
export function createScenarioGenerator(seed = SCENARIO_SEED): () => Scenario {
  const random = createRandom(seed);
  const pick = <T>(weighted: Array<[T, number]>): T => {
    let r = random() * weighted.reduce((s, [, w]) => s + w, 0);
    for (const [v, w] of weighted) if ((r -= w) <= 0) return v;
    return weighted[weighted.length - 1]![0];
  };
  const between = (lo: number, hi: number, step: number) =>
    lo + step * Math.floor(random() * ((hi - lo) / step + 1));

  return () => {
    const size = pick([
      [1, 25],
      [2, 30],
      [3, 20],
      [4, 17],
      [5, 8],
    ]);
    const children: boolean[] = [];
    const members: HouseholdMember[] = Array.from({ length: size }, (_, i) => {
      const child = i >= 2 && random() < 0.6;
      children.push(child);
      const restriction = pick<DietTag | null>([
        [null, 70],
        ['vegetarian', 10],
        ['vegan', 4],
        ['gluten-free', 5],
        ['dairy-free', 4],
        ['nut-free', 4],
        ['pork-free', 3],
      ]);
      return {
        name: `p${i + 1}`,
        dailyCalories: child ? between(1200, 1800, 100) : between(1800, 2600, 100),
        restrictions: restriction ? [restriction] : [],
      };
    });
    const equivalents = members.reduce((s, m) => s + m.dailyCalories, 0) / 2000;
    const perPerson = between(35, 85, 1);
    return { members, children, perPerson, budgetCents: Math.round(perPerson * equivalents * 100) };
  };
}

export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
export const pct = (x: number, digits = 1) => `${(x * 100).toFixed(digits)}%`;
/** Nearest-rank quantile (q in 0..1). */
export const quantile = (xs: number[], q: number) => {
  const sorted = [...xs].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))]!;
};

/** Seed for assigning goals, kept apart from SCENARIO_SEED so the households don't change. */
export const GOAL_SEED = 7;

/**
 * Give each person in a scenario a goal: adults are split evenly between maintenance,
 * cutting and bulking, half of them with a body weight of 120–240 lb; children stay on
 * maintenance. Uses its own random stream, so the households match the other scripts.
 */
export function createGoalAssigner(seed = GOAL_SEED): (s: Scenario) => Scenario {
  const random = createRandom(seed);
  return (s) => ({
    ...s,
    members: s.members.map((m, i) => {
      const child = s.children[i]!;
      const goal: Goal = child ? 'maintenance' : GOALS[Math.floor(random() * GOALS.length)]!;
      const withWeight = !child && random() < 0.5;
      return {
        ...m,
        goal: withWeight ? { goal, bodyWeightLb: 120 + 10 * Math.floor(random() * 13) } : { goal },
      };
    }),
  });
}
