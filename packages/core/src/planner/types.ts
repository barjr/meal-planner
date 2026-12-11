import type { ShoppingList } from '../cost';
import type { DietTag } from '../diet';
import type { Cents, MealType, Product, Recipe } from '../types';

export const DAYS = 7;

export interface HouseholdMember {
  name: string;
  dailyCalories: number;
  restrictions: readonly DietTag[];
}

/**
 * Which recipe fills each meal of the week, indexed by day (0 = first day).
 * A lunch of `null` means "leftovers from the previous day's dinner": that dinner is
 * cooked in a double batch. Day 0's lunch can't be leftovers.
 */
export interface Selection {
  breakfast: string[];
  lunch: Array<string | null>;
  dinner: string[];
}

export interface SlotRef {
  day: number;
  meal: MealType;
}

export interface ScoreWeights {
  /** Points per dollar over budget. Large, so budget behaves as a hard constraint. */
  overBudgetPerDollar: number;
  /** Points per percentage point of calorie error. */
  caloriePerPct: number;
  /** Points per dollar of food bought but not used (partial packages). */
  wastePerDollar: number;
  /** Points per percentage point of the budget spent. Prefers cheaper plans when all else is equal. */
  spendPerPct: number;
  /** Points each time a breakfast recipe repeats within the week. */
  breakfastRepeat: number;
  /** Points each time a lunch recipe repeats (leftover lunches don't count). */
  lunchRepeat: number;
  /** Points each time a dinner repeats. Only possible when a diet leaves fewer than 7 dinners. */
  dinnerRepeat: number;
  /** Points per leftover lunch; small, so leftovers are used when they save money. */
  leftoverLunch: number;
}

export interface PlannerOptions {
  /** Share of each person's daily calories the planned meals should cover (the rest is snacks). */
  calorieCoverage: number;
  /** Smallest and largest portion a person can be given, in servings per meal. */
  minPortion: number;
  maxPortion: number;
  allowLeftoverLunches: boolean;
  /** Seed for the random number generator, so plans are reproducible. */
  seed: number;
  /** Skip local search and return the greedy plan (used by the benchmark for comparison). */
  greedyOnly: boolean;
  /** Number of perturb-and-improve rounds after the first local optimum. */
  restarts: number;
  /** Hard cap on plan evaluations, to bound running time. */
  maxEvaluations: number;
  weights: ScoreWeights;
}

export interface PlannerInput {
  budgetCents: Cents;
  members: HouseholdMember[];
  recipes: Recipe[];
  products: ReadonlyMap<string, Product>;
  /** Effective price per package of each product at the chosen store. */
  prices: ReadonlyMap<string, Cents>;
  /** Staples the household already has (e.g. salt, oil). They cost nothing this week. */
  ownedStaples?: readonly string[];
  options?: Partial<Omit<PlannerOptions, 'weights'>> & { weights?: Partial<ScoreWeights> };
}

export interface PlannedMeal {
  day: number;
  meal: MealType;
  recipeId: string;
  /** True for a lunch made from the previous night's dinner. */
  isLeftover: boolean;
  /** Servings eaten at this meal by the whole household. */
  servings: number;
  calories: number;
}

export interface MemberCalories {
  name: string;
  /** Servings this person eats at each meal. */
  portion: number;
  plannedCalories: number;
  targetCalories: number;
}

export interface PlanEvaluation {
  costCents: Cents;
  budgetCents: Cents;
  budgetLeftCents: Cents;
  withinBudget: boolean;
  /**
   * Portions are scaled by this factor (at most 1) when full portions would exceed
   * the budget. Below 1 means the budget, not the recipes, limited calories.
   */
  portionScale: number;
  members: MemberCalories[];
  caloriesPlanned: number;
  calorieTarget: number;
  /** |planned - target| / target, summed over people. 0 is perfect. */
  calorieError: number;
  /**
   * Value of perishable food bought but not used (partial bags of spinach, the rest
   * of a loaf). Shelf-stable leftovers carry over to next week, so they don't count.
   */
  wasteCents: Cents;
  repeats: { breakfast: number; lunch: number; dinner: number };
  leftoverLunches: number;
  score: number;
  meals: PlannedMeal[];
  shoppingList: ShoppingList;
}

export interface ExcludedRecipe {
  recipeId: string;
  reason: 'diet' | 'unpriced';
}

export interface PlanResult {
  selection: Selection;
  evaluation: PlanEvaluation;
  excluded: ExcludedRecipe[];
  warnings: string[];
  stats: { evaluations: number; greedyScore: number; finalScore: number; elapsedMs: number };
}

export interface SwapOption {
  recipeId: string;
  name: string;
  costCents: Cents;
  budgetLeftCents: Cents;
  /** Flagged, not hidden: choosing it would push the plan over budget. */
  overBudget: boolean;
  caloriesPlanned: number;
  /** Change in plan score; negative is better. */
  scoreDelta: number;
  isCurrent: boolean;
}

export class PlannerError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlannerError';
  }
}
