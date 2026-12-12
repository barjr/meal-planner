/**
 * Turning a person's goal (maintenance, cutting or bulking) into daily calorie and
 * macro targets. All the numbers live here so they are easy to tune.
 *
 * These are general guidelines for meal planning, not medical or dietary advice.
 */

export const GOALS = ['maintenance', 'cutting', 'bulking'] as const;
export type Goal = (typeof GOALS)[number];

export function isGoal(value: string): value is Goal {
  return (GOALS as readonly string[]).includes(value);
}

/** Calories per gram of each macronutrient. */
export const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9 } as const;

export interface GoalPreset {
  /** Multiplier on maintenance calories: 0.8 is a 20% deficit. */
  calorieFactor: number;
  /** Share of calories from each macro. Sums to 1. */
  split: { protein: number; carbs: number; fat: number };
  /** Daily protein in grams per pound of body weight, used when a weight is given. */
  proteinPerLb: number;
}

export const GOAL_PRESETS: Record<Goal, GoalPreset> = {
  maintenance: {
    calorieFactor: 1,
    split: { protein: 0.25, carbs: 0.45, fat: 0.3 },
    proteinPerLb: 0.8,
  },
  // A 20% deficit with extra protein, which helps keep muscle while losing fat.
  cutting: {
    calorieFactor: 0.8,
    split: { protein: 0.35, carbs: 0.35, fat: 0.3 },
    proteinPerLb: 1.0,
  },
  // A modest 10% surplus, mostly from carbs, to fuel training.
  bulking: {
    calorieFactor: 1.1,
    split: { protein: 0.25, carbs: 0.5, fat: 0.25 },
    proteinPerLb: 0.8,
  },
};

/** Sensible bounds for an optional body weight, in pounds. */
export const BODY_WEIGHT_LB = { min: 50, max: 700 } as const;

/** Calories in the given grams of protein, carbs and fat. */
export function macroCalories(t: Pick<DailyTargets, 'proteinG' | 'carbsG' | 'fatG'>): number {
  return t.proteinG * KCAL_PER_G.protein + t.carbsG * KCAL_PER_G.carbs + t.fatG * KCAL_PER_G.fat;
}

/** Daily targets for one person. */
export interface DailyTargets {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

/** A person's goal, plus anything they set by hand. */
export interface MemberGoal {
  goal: Goal;
  /** Optional. When given, protein is set per pound of body weight instead of by share. */
  bodyWeightLb?: number;
  /** Numbers typed by hand win over the goal's suggestion. */
  overrides?: Partial<DailyTargets>;
}

/**
 * Daily targets from maintenance calories and a goal.
 *
 * 1. Calories: maintenance x the goal's factor, unless overridden.
 * 2. Protein: body weight x grams per pound when a weight is given, otherwise the goal's
 *    share of calories; an override wins.
 * 3. Carbs and fat share the calories protein leaves, in the goal's carbs-to-fat ratio. If
 *    one of them is overridden, the other takes what's left. Nothing goes below zero.
 *
 * Grams are rounded to whole numbers; adjusted calories to the nearest 10.
 */
export function dailyTargets(maintenanceCalories: number, memberGoal: MemberGoal): DailyTargets {
  const preset = GOAL_PRESETS[memberGoal.goal];
  const o = memberGoal.overrides ?? {};

  // Adjusted targets are rounded to the nearest 10; maintenance keeps what was entered.
  const calories =
    o.calories ??
    (preset.calorieFactor === 1
      ? maintenanceCalories
      : Math.round((maintenanceCalories * preset.calorieFactor) / 10) * 10);

  const proteinG =
    o.proteinG ??
    (memberGoal.bodyWeightLb !== undefined
      ? memberGoal.bodyWeightLb * preset.proteinPerLb
      : (calories * preset.split.protein) / KCAL_PER_G.protein);

  const rest = Math.max(0, calories - proteinG * KCAL_PER_G.protein);
  let carbsG: number;
  let fatG: number;
  if (o.carbsG !== undefined && o.fatG !== undefined) {
    carbsG = o.carbsG;
    fatG = o.fatG;
  } else if (o.carbsG !== undefined) {
    carbsG = o.carbsG;
    fatG = Math.max(0, rest - carbsG * KCAL_PER_G.carbs) / KCAL_PER_G.fat;
  } else if (o.fatG !== undefined) {
    fatG = o.fatG;
    carbsG = Math.max(0, rest - fatG * KCAL_PER_G.fat) / KCAL_PER_G.carbs;
  } else {
    const carbShare = preset.split.carbs / (preset.split.carbs + preset.split.fat);
    carbsG = (rest * carbShare) / KCAL_PER_G.carbs;
    fatG = (rest * (1 - carbShare)) / KCAL_PER_G.fat;
  }

  return {
    calories,
    proteinG: Math.round(proteinG),
    carbsG: Math.round(carbsG),
    fatG: Math.round(fatG),
  };
}
