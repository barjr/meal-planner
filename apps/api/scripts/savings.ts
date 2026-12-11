/**
 * What the planner's shopping logic is worth, measured on the same households as the
 * planner benchmark. Writes docs/measurements/savings.md.
 *
 *   pnpm --filter @meal-planner/api measure:savings [count]
 *
 * Three comparisons, each on the plan the planner actually returns:
 *
 * 1. Consolidated list vs. shopping recipe by recipe. The naive shopper buys whole
 *    packages for each meal separately and buys every staple once per recipe; the
 *    app sums every ingredient across the week before rounding up to packages and
 *    buys each staple once.
 * 2. Whole-package totals vs. per-serving costing. Many recipe apps cost a recipe
 *    as quantity × price per unit. That is not what the register charges; this
 *    measures how far off it would be.
 * 3. Planner vs. a random plan. A random diet-safe week (no leftovers) priced with
 *    the same consolidated list, to show what the search adds.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  buildShoppingList,
  createRandom,
  DAYS,
  evaluatePlan,
  planWeek,
  suitsHousehold,
  type DietTag,
  type MealType,
  type PlannedRecipe,
  type PlannerInput,
  type Selection,
  type ShoppingListLine,
} from '@meal-planner/core';
import { seedProducts, seedRecipes } from '../src/seed-data';
import { createScenarioGenerator, mean, OWNED_STAPLES, pct, quantile } from './lib/scenarios';

const COUNT = Number(process.argv[2] ?? 300);
const products = new Map(seedProducts.map((p) => [p.id, p]));
const shelfPrices = new Map(seedProducts.map((p) => [p.id, p.mockPriceCents]));
/** What the planner pays: owned staples are free. */
const paid = new Map(shelfPrices);
for (const id of OWNED_STAPLES) if (products.get(id)?.isStaple) paid.set(id, 0);
const paidQuotes = new Map([...paid].map(([id, priceCents]) => [id, { priceCents }]));
const recipesById = new Map(seedRecipes.map((r) => [r.id, r]));
const dollars = (cents: number) => `$${(cents / 100).toFixed(2)}`;

/** Each cooking event in a selection: one per meal, with dinners doubled for leftovers. */
function cookingEvents(sel: Selection, servings: number): PlannedRecipe[] {
  const events: PlannedRecipe[] = [];
  for (let d = 0; d < DAYS; d++) {
    events.push({ recipe: recipesById.get(sel.breakfast[d]!)!, servings });
    const lunch = sel.lunch[d];
    if (lunch) events.push({ recipe: recipesById.get(lunch)!, servings });
    const doubled = d + 1 < DAYS && sel.lunch[d + 1] === null;
    events.push({
      recipe: recipesById.get(sel.dinner[d]!)!,
      servings: servings * (doubled ? 2 : 1),
    });
  }
  return events;
}

const random = createRandom(99);
/** A random week of diet-safe recipes, cycling through the options before repeating. */
function randomSelection(restrictions: DietTag[]): Selection {
  const week = (meal: MealType) => {
    const options = seedRecipes
      .filter((r) => r.mealType === meal && suitsHousehold(r, products, restrictions))
      .map((r) => r.id);
    const out: string[] = [];
    while (out.length < DAYS) {
      const deck = [...options];
      while (deck.length && out.length < DAYS) {
        out.push(deck.splice(Math.floor(random() * deck.length), 1)[0]!);
      }
    }
    return out;
  };
  return { breakfast: week('breakfast'), lunch: week('lunch'), dinner: week('dinner') };
}

interface Row {
  optimized: number;
  perMeal: number;
  perMealStaplesOnce: number;
  prorated: number;
  withinBudget: boolean;
  waste: number;
  calorieAccuracy: number;
  random: { cost: number; withinBudget: boolean; waste: number; calorieAccuracy: number };
}

async function main() {
  const scenario = createScenarioGenerator();
  const rows: Row[] = [];

  for (let i = 0; i < COUNT; i++) {
    const s = scenario();
    const input: PlannerInput = {
      budgetCents: s.budgetCents,
      members: s.members,
      recipes: seedRecipes,
      products,
      prices: shelfPrices,
      ownedStaples: OWNED_STAPLES,
    };
    // Same seed per household as the planner benchmark, so these are the same plans.
    const plan = planWeek({ ...input, options: { seed: i + 1 } });
    const ev = plan.evaluation;

    const perEvent = cookingEvents(plan.selection, s.members.length).map(
      (e) => buildShoppingList([e], products, paidQuotes).lines,
    );
    const lineCost = (l: ShoppingListLine) => l.lineTotalCents ?? 0;
    const perMeal = perEvent.flat().reduce((sum, l) => sum + lineCost(l), 0);
    // The same, but with staples bought once for the week, to separate the two effects.
    const perMealStaplesOnce =
      perEvent
        .flat()
        .filter((l) => !l.isStaple)
        .reduce((sum, l) => sum + lineCost(l), 0) +
      ev.shoppingList.lines.filter((l) => l.isStaple).reduce((sum, l) => sum + lineCost(l), 0);
    const prorated = ev.shoppingList.lines.reduce(
      (sum, l) =>
        sum + (l.quantityUsed / products.get(l.productId)!.packageSize) * paid.get(l.productId)!,
      0,
    );
    const restrictions = [...new Set(s.members.flatMap((m) => m.restrictions))];
    const rnd = evaluatePlan(input, randomSelection(restrictions));

    rows.push({
      optimized: ev.costCents,
      perMeal,
      perMealStaplesOnce,
      prorated,
      withinBudget: ev.withinBudget,
      waste: ev.wasteCents / ev.costCents,
      calorieAccuracy: 1 - ev.calorieError,
      random: {
        cost: rnd.costCents,
        withinBudget: rnd.withinBudget,
        waste: rnd.wasteCents / rnd.costCents,
        calorieAccuracy: 1 - rnd.calorieError,
      },
    });
  }

  const savings = rows.map((r) => 1 - r.optimized / r.perMeal);
  const understated = rows.map((r) => 1 - r.prorated / r.optimized);
  const share = (f: (r: Row) => boolean) => pct(mean(rows.map((r) => (f(r) ? 1 : 0))));

  const lines = [
    '# Savings and price accuracy',
    '',
    `Generated by \`pnpm --filter @meal-planner/api measure:savings ${COUNT}\` on ${new Date().toISOString().slice(0, 10)}.`,
    `Uses the same ${COUNT} random households, budgets and planner seeds as`,
    '[planner-results.md](../planner-results.md), with mock shelf prices modelled on Kroger prices.',
    'Salt, pepper and olive oil are assumed to be in the pantry.',
    '',
    '## Consolidated shopping list vs. buying recipe by recipe',
    '',
    'Same meals, two ways to shop. The app sums each ingredient across the week before rounding',
    'up to whole packages, and buys each staple once. The naive shopper buys whole packages for',
    'each meal separately, and a new package of each staple for every recipe that uses it.',
    '',
    '| Metric | Value |',
    '| --- | --- |',
    `| Average weekly cost, recipe by recipe | ${dollars(mean(rows.map((r) => r.perMeal)))} |`,
    `| Average weekly cost, consolidated list | ${dollars(mean(rows.map((r) => r.optimized)))} |`,
    `| Average saving | **${pct(mean(savings))}** (${dollars(mean(rows.map((r) => r.perMeal - r.optimized)))} a week) |`,
    `| Median saving (10th–90th percentile) | ${pct(quantile(savings, 0.5))} (${pct(quantile(savings, 0.1))}–${pct(quantile(savings, 0.9))}) |`,
    `| Saving from sharing packages alone (staples bought once either way) | ${pct(mean(rows.map((r) => 1 - r.optimized / r.perMealStaplesOnce)))} (${dollars(mean(rows.map((r) => r.perMealStaplesOnce - r.optimized)))} a week) |`,
    '',
    '## Whole-package totals vs. per-serving costing',
    '',
    'Per-serving costing (quantity used × price per unit) is what many recipe apps show. The app',
    'prices the whole packages you have to buy, which is what the register charges.',
    '',
    '| Metric | Value |',
    '| --- | --- |',
    `| Average amount per-serving costing would understate the bill | **${pct(mean(understated))}** |`,
    `| Median (90th percentile) | ${pct(quantile(understated, 0.5))} (${pct(quantile(understated, 0.9))}) |`,
    `| Average understatement in dollars | ${dollars(mean(rows.map((r) => r.optimized - r.prorated)))} a week |`,
    '',
    '## Planner vs. a random diet-safe week',
    '',
    '| Metric | Random week | Planner |',
    '| --- | --- | --- |',
    `| Plans within budget | ${share((r) => r.random.withinBudget)} | ${share((r) => r.withinBudget)} |`,
    `| Average weekly cost | ${dollars(mean(rows.map((r) => r.random.cost)))} | ${dollars(mean(rows.map((r) => r.optimized)))} |`,
    `| Perishable waste, share of spend | ${pct(mean(rows.map((r) => r.random.waste)))} | ${pct(mean(rows.map((r) => r.waste)))} |`,
    `| Calorie accuracy | ${pct(mean(rows.map((r) => r.random.calorieAccuracy)))} | ${pct(mean(rows.map((r) => r.calorieAccuracy)))} |`,
    '',
  ];

  const dir = path.resolve(__dirname, '../../../docs/measurements');
  await mkdir(dir, { recursive: true });
  const out = path.join(dir, 'savings.md');
  await writeFile(out, lines.join('\n'));
  console.info(lines.join('\n'));
  console.info(`Wrote ${out}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
