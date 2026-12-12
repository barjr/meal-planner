import {
  BODY_WEIGHT_LB,
  dailyTargets,
  macroCalories,
  type DailyTargets,
  type Goal,
  type MemberGoal,
} from '@meal-planner/core';

export const GOAL_LABELS: Record<Goal, string> = {
  maintenance: 'Maintain',
  cutting: 'Cut',
  bulking: 'Bulk',
};

/** One line on what each goal does, shown under the picker. */
export const GOAL_HINTS: Record<Goal, string> = {
  maintenance: 'Same calories, balanced protein, carbs and fat.',
  cutting: '20% fewer calories with extra protein, to lose fat and keep muscle.',
  bulking: '10% more calories, mostly from carbs, to build muscle.',
};

export const TARGET_FIELDS = [
  ['calories', 'Calories', 'cal'],
  ['proteinG', 'Protein', 'g'],
  ['carbsG', 'Carbs', 'g'],
  ['fatG', 'Fat', 'g'],
] as const;
export type TargetField = (typeof TARGET_FIELDS)[number][0];

/** A person's goal as typed into the form. Empty strings mean "use the suggestion". */
export interface GoalDraft {
  goal: Goal | null;
  weight: string;
  overrides: Record<TargetField, string>;
}

export const EMPTY_OVERRIDES: Record<TargetField, string> = {
  calories: '',
  proteinG: '',
  carbsG: '',
  fatG: '',
};

export function draftFromGoal(goal: MemberGoal | undefined): GoalDraft {
  const o = goal?.overrides ?? {};
  const str = (v: number | undefined) => (v === undefined ? '' : String(v));
  return {
    goal: goal?.goal ?? null,
    weight: str(goal?.bodyWeightLb),
    overrides: {
      calories: str(o.calories),
      proteinG: str(o.proteinG),
      carbsG: str(o.carbsG),
      fatG: str(o.fatG),
    },
  };
}

const RANGES: Record<TargetField, [min: number, max: number]> = {
  calories: [500, 6000],
  proteinG: [0, 1000],
  carbsG: [0, 1000],
  fatG: [0, 1000],
};

/** A plain decimal number as typed ("180", "180.5"), or NaN for anything else. */
function parse(raw: string): number {
  const t = raw.trim();
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}

function weightOk(raw: string): boolean {
  const w = parse(raw);
  return w >= BODY_WEIGHT_LB.min && w <= BODY_WEIGHT_LB.max;
}

function overrideOk(field: TargetField, raw: string): boolean {
  const v = parse(raw);
  const [min, max] = RANGES[field];
  return Number.isInteger(v) && v >= min && v <= max;
}

/** What's wrong with a person's goal fields, as sentences naming them. */
export function goalErrors(draft: GoalDraft, who: string): string[] {
  if (!draft.goal) return [];
  const errors: string[] = [];
  if (draft.weight.trim() && !weightOk(draft.weight)) {
    errors.push(
      `${who}'s body weight must be ${BODY_WEIGHT_LB.min} to ${BODY_WEIGHT_LB.max} lb, or left blank.`,
    );
  }
  for (const [field, label, unit] of TARGET_FIELDS) {
    const raw = draft.overrides[field];
    if (!raw.trim() || overrideOk(field, raw)) continue;
    const [min, max] = RANGES[field];
    errors.push(
      `${who}'s ${label.toLowerCase()} must be a whole number from ${min.toLocaleString('en-US')} to ${max.toLocaleString('en-US')} ${unit}, or left blank.`,
    );
  }
  return errors;
}

/** The goal to save, or undefined for "calories only". Assumes the draft is valid. */
export function goalFromDraft(draft: GoalDraft): MemberGoal | undefined {
  if (!draft.goal) return undefined;
  const goal: MemberGoal = { goal: draft.goal };
  if (draft.weight.trim()) goal.bodyWeightLb = parse(draft.weight);
  const overrides: MemberGoal['overrides'] = {};
  for (const [field] of TARGET_FIELDS) {
    const raw = draft.overrides[field];
    if (raw.trim()) overrides[field] = parse(raw);
  }
  if (Object.keys(overrides).length) goal.overrides = overrides;
  return goal;
}

/**
 * The daily targets a draft works out to, for the live preview. Each field that doesn't
 * parse yet is ignored on its own, so the preview keeps the valid ones while someone
 * types. Null without a goal, or without usable calories.
 */
export function previewTargets(maintenanceCalories: string, draft: GoalDraft): DailyTargets | null {
  if (!draft.goal) return null;
  const usable: GoalDraft = {
    goal: draft.goal,
    weight: weightOk(draft.weight) ? draft.weight : '',
    overrides: { ...EMPTY_OVERRIDES },
  };
  for (const [field] of TARGET_FIELDS) {
    if (overrideOk(field, draft.overrides[field])) usable.overrides[field] = draft.overrides[field];
  }
  const goal = goalFromDraft(usable)!;
  const cal = parse(maintenanceCalories);
  const calOk = Number.isInteger(cal) && cal >= 500 && cal <= 6000;
  // A calorie target set by hand doesn't need maintenance calories.
  if (!calOk && goal.overrides?.calories === undefined) return null;
  return dailyTargets(calOk ? cal : goal.overrides!.calories!, goal);
}

/**
 * A note when protein, carbs and fat add up to more than 10% away from the calorie
 * target (the same check the planner warns about), or null when they agree.
 */
export function mismatchNote(t: DailyTargets): string | null {
  const kcal = Math.round(macroCalories(t));
  const share = kcal / t.calories;
  if (share >= 0.9 && share <= 1.1) return null;
  return `These add up to ${kcal.toLocaleString('en-US')} calories, not ${t.calories.toLocaleString('en-US')}.`;
}

/** "1,600 cal · 140 g protein · 140 g carbs · 53 g fat" */
export function describeTargets(t: DailyTargets): string {
  return [
    `${t.calories.toLocaleString('en-US')} cal`,
    `${t.proteinG} g protein`,
    `${t.carbsG} g carbs`,
    `${t.fatG} g fat`,
  ].join(' · ');
}
