import type { ShoppingList } from '../cost';
import type { DietTag } from '../diet';
import type { DailyTargets, Goal, MemberGoal } from '../goals';
import type { Cents, MealType, Product, Recipe } from '../types';

export const DAYS = 7;

export interface HouseholdMember {
  name: string;
  /** Maintenance calories: what this person eats a day to hold their weight. */
  dailyCalories: number;
  restrictions: readonly DietTag[];
  /**
   * Optional goal. With one, the calorie target follows the goal and the planner also
   * aims for protein, carbs and fat. Without one, it plans for calories only, as before.
   */
  goal?: MemberGoal;
}

/** Grams of each macronutrient. */
export interface Macros {
  proteinG: number;
  carbsG: number;
  fatG: number;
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
  /** One snack recipe per day. Each person eats 0 or more whole servings of it. */
  snack: string[];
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
  /**
   * Points per percentage point of macro error (protein, carbs and fat averaged), for
   * people with a goal. Lower than calories, since calories are the primary target.
   */
  macroPerPct: number;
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
  /** Points each time a snack recipe repeats within the week. */
  snackRepeat: number;
  /**
   * Points per meal that reuses a recipe from `avoidRecipes` (the week being replaced),
   * so "Plan a new week" leans toward other meals without giving up budget or calories.
   */
  previousWeek: number;
}

export interface PlannerOptions {
  /**
   * Share of each person's daily calories the plan should cover, snacks included. The
   * rest leaves room for drinks and extras.
   */
  calorieCoverage: number;
  /** Most snack servings one person eats in a day. */
  maxSnacksPerDay: number;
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
  /**
   * Any product the household already has on hand this week (e.g. a bag of rice or
   * onions), marked from the shopping list. Unlike owned staples these can be any
   * product, and they cost nothing for this plan.
   */
  onHand?: readonly string[];
  /**
   * Recipes to steer away from, usually last plan's: each meal that uses one costs
   * `weights.previousWeek`. A preference, never a rule, so a small catalog still plans.
   */
  avoidRecipes?: readonly string[];
  options?: Partial<Omit<PlannerOptions, 'weights'>> & { weights?: Partial<ScoreWeights> };
}

export interface PlannedMeal {
  day: number;
  meal: MealType;
  recipeId: string;
  /** True for a lunch made from the previous night's dinner. */
  isLeftover: boolean;
  /**
   * Servings made. One per person for breakfast, lunch and dinner; for a snack, the
   * sum of everyone's snack servings that day (0 when nobody needs one).
   */
  servings: number;
  calories: number;
}

export interface MemberCalories {
  name: string;
  /** Whole snack servings this person eats each day, sized to their calorie target. */
  snacksPerDay: number;
  plannedCalories: number;
  targetCalories: number;
  /** Their goal, or null when they plan for calories only. */
  goal: Goal | null;
  /** Their daily targets from the goal (before calorie coverage), or null without a goal. */
  dailyTargets: DailyTargets | null;
  /** Grams of protein, carbs and fat planned for the week. */
  plannedMacros: Macros;
  /** Weekly macro targets (daily x 7 x coverage), or null without a goal. */
  targetMacros: Macros | null;
}

export interface PlanEvaluation {
  costCents: Cents;
  budgetCents: Cents;
  budgetLeftCents: Cents;
  withinBudget: boolean;
  members: MemberCalories[];
  caloriesPlanned: number;
  calorieTarget: number;
  /** |planned - target| / target, summed over people. 0 is perfect. */
  calorieError: number;
  /** Macros planned for the whole household this week. */
  macrosPlanned: Macros;
  /**
   * Mean relative error of protein, carbs and fat, averaged over people with a goal.
   * 0 is perfect; null when nobody in the household has a goal.
   */
  macroError: number | null;
  /**
   * Value of perishable food bought but not used (partial bags of spinach, the rest
   * of a loaf). Shelf-stable leftovers carry over to next week, so they don't count.
   */
  wasteCents: Cents;
  repeats: { breakfast: number; lunch: number; dinner: number; snack: number };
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
  /** Grams of protein planned for the household this week, rounded. */
  proteinPlanned: number;
  /** The plan's macro error with this recipe (see PlanEvaluation.macroError). */
  macroError: number | null;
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
