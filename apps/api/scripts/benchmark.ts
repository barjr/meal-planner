/**
 * Measures the planner across many randomly generated households and budgets and
 * writes the results to docs/planner-results.md.
 *
 *   pnpm --filter @meal-planner/api benchmark [count]
 *
 * Uses the curated recipes and the mock shelf prices, with a fixed seed, so results
 * are reproducible and comparable between planner versions.
 */
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { GOALS, planWeek, type Goal, type PlanResult } from '@meal-planner/core';
import { seedProducts, seedRecipes } from '../src/seed-data';
import {
  createGoalAssigner,
  createScenarioGenerator,
  mean,
  OWNED_STAPLES,
  pct,
  type Scenario,
} from './lib/scenarios';

const COUNT = Number(process.argv[2] ?? 300);

const products = new Map(seedProducts.map((p) => [p.id, p]));
const prices = new Map(seedProducts.map((p) => [p.id, p.mockPriceCents]));
const scenario = createScenarioGenerator();
const assignGoals = createGoalAssigner();

interface Row {
  s: Scenario;
  greedy: PlanResult;
  full: PlanResult;
}

const quantile = (xs: number[], q: number) =>
  [...xs].sort((a, b) => a - b)[Math.floor(q * (xs.length - 1))]!;

function metrics(results: PlanResult[], scenarios: Scenario[]) {
  const ok = results.filter((r) => r.evaluation.withinBudget);
  return {
    withinBudget: ok.length / results.length,
    underBudget: mean(ok.map((r) => r.evaluation.budgetLeftCents / r.evaluation.budgetCents)),
    calorieAccuracy: mean(results.map((r) => 1 - r.evaluation.calorieError)),
    coverage: mean(results.map((r) => r.evaluation.caloriesPlanned / r.evaluation.calorieTarget)),
    everyoneWithin15: mean(
      results.map((r) =>
        r.evaluation.members.every(
          (m) => Math.abs(m.plannedCalories / m.targetCalories - 1) <= 0.15,
        )
          ? 1
          : 0,
      ),
    ),
    waste: mean(results.map((r) => r.evaluation.wasteCents / r.evaluation.costCents)),
    distinctLunches: mean(
      results.map(
        (r) =>
          new Set(
            r.selection.lunch.map((x, day) =>
              x === null ? `leftover:${r.selection.dinner[day - 1]}` : x,
            ),
          ).size,
      ),
    ),
    distinctBreakfasts: mean(results.map((r) => new Set(r.selection.breakfast).size)),
    leftovers: mean(results.map((r) => r.evaluation.leftoverLunches)),
    score: mean(results.map((r) => r.evaluation.score)),
    medianMs: quantile(
      results.map((r) => r.stats.elapsedMs),
      0.5,
    ),
    p95Ms: quantile(
      results.map((r) => r.stats.elapsedMs),
      0.95,
    ),
    count: scenarios.length,
  };
}

type MacroKey = 'proteinG' | 'carbsG' | 'fatG';
const MACROS: Array<[MacroKey, string]> = [
  ['proteinG', 'Protein'],
  ['carbsG', 'Carbs'],
  ['fatG', 'Fat'],
];

/** Everyone with a goal across a set of plans, optionally only those on one goal. */
const goalMembers = (results: PlanResult[], goal?: Goal) =>
  results.flatMap((r) =>
    r.evaluation.members.filter((m) => m.targetMacros && (!goal || m.goal === goal)),
  );

/** 1 − |planned − target| / target for one macro, averaged over people with a goal. */
const macroAccuracy = (results: PlanResult[], key: MacroKey, goal?: Goal) =>
  mean(
    goalMembers(results, goal).map(
      (m) => 1 - Math.abs(m.plannedMacros[key] / m.targetMacros![key] - 1),
    ),
  );

/** Planned / target for one macro, averaged: shows whether misses are over or under. */
const macroShare = (results: PlanResult[], key: MacroKey, goal: Goal) =>
  mean(goalMembers(results, goal).map((m) => m.plannedMacros[key] / m.targetMacros![key]));

function goalSection(scenarios: Scenario[], off: PlanResult[], on: PlanResult[]): string[] {
  const lines: string[] = [];
  const people = goalMembers(on).length;
  const withWeight = scenarios.flatMap((s) => s.members).filter((m) => m.goal?.bodyWeightLb);
  lines.push(
    '## Households with goals',
    '',
    `The same ${scenarios.length} households, now with a goal per person: adults are split evenly`,
    'between maintenance, cutting and bulking, and half of them give a body weight (120–240 lb), so',
    'protein is set per pound; children stay on maintenance. That is',
    `${people} people, ${withWeight.length} with a body weight. Each household is planned twice: once`,
    'ignoring macros (macro weight 0, calories still follow the goal) and once aiming for them.',
    '',
    '| Metric | Calories only | With macro targets |',
    '| --- | --- | --- |',
  );
  const within = (rs: PlanResult[]) => mean(rs.map((r) => (r.evaluation.withinBudget ? 1 : 0)));
  const cal = (rs: PlanResult[]) => mean(rs.map((r) => 1 - r.evaluation.calorieError));
  // Per person, like the per-macro rows: 1 − the mean miss of protein, carbs and fat.
  const macro = (rs: PlanResult[]) => mean(MACROS.map(([key]) => macroAccuracy(rs, key)));
  const proteinWithin15 = (rs: PlanResult[]) =>
    mean(
      goalMembers(rs).map((m) =>
        Math.abs(m.plannedMacros.proteinG / m.targetMacros!.proteinG - 1) <= 0.15 ? 1 : 0,
      ),
    );
  const ms = (rs: PlanResult[]) =>
    [...rs.map((r) => r.stats.elapsedMs)].sort((a, b) => a - b)[Math.floor(rs.length / 2)];
  lines.push(`| Plans within budget | ${pct(within(off))} | ${pct(within(on))} |`);
  lines.push(`| Average calorie accuracy | ${pct(cal(off))} | ${pct(cal(on))} |`);
  lines.push(`| Average macro accuracy | ${pct(macro(off))} | ${pct(macro(on))} |`);
  for (const [key, label] of MACROS) {
    lines.push(
      `| ${label} accuracy | ${pct(macroAccuracy(off, key))} | ${pct(macroAccuracy(on, key))} |`,
    );
  }
  lines.push(
    `| People within 15% of their protein target | ${pct(proteinWithin15(off))} | ${pct(proteinWithin15(on))} |`,
  );
  lines.push(`| Planning time, median | ${ms(off)} ms | ${ms(on)} ms |`);
  lines.push('');

  lines.push(
    '### Planned as a share of target, by goal (with macro targets)',
    '',
    'Over 100% means more than the target. Shows which way the misses go.',
    '',
    '| Goal | People | Protein | Carbs | Fat |',
    '| --- | --- | --- | --- | --- |',
  );
  for (const goal of GOALS) {
    const n = goalMembers(on, goal).length;
    if (!n) continue;
    lines.push(
      `| ${goal} | ${n} | ${MACROS.map(([k]) => pct(macroShare(on, k, goal), 0)).join(' | ')} |`,
    );
  }
  lines.push('');
  return lines;
}

async function main() {
  const rows: Row[] = [];
  for (let i = 0; i < COUNT; i++) {
    const s = scenario();
    const input = {
      budgetCents: s.budgetCents,
      members: s.members,
      recipes: seedRecipes,
      products,
      prices,
      ownedStaples: OWNED_STAPLES,
    };
    const greedy = planWeek({ ...input, options: { greedyOnly: true } });
    const full = planWeek({ ...input, options: { seed: i + 1 } });
    rows.push({ s, greedy, full });
    if ((i + 1) % 25 === 0) console.info(`${i + 1}/${COUNT}`);
  }

  // The same households again, with goals.
  const goalScenarios = rows.map((r) => assignGoals(r.s));
  const caloriesOnly: PlanResult[] = [];
  const withMacros: PlanResult[] = [];
  goalScenarios.forEach((s, i) => {
    const input = {
      budgetCents: s.budgetCents,
      members: s.members,
      recipes: seedRecipes,
      products,
      prices,
      ownedStaples: OWNED_STAPLES,
    };
    caloriesOnly.push(
      planWeek({ ...input, options: { seed: i + 1, weights: { macroPerPct: 0 } } }),
    );
    withMacros.push(planWeek({ ...input, options: { seed: i + 1 } }));
    if ((i + 1) % 25 === 0) console.info(`goals ${i + 1}/${COUNT}`);
  });

  const bands: Array<[string, (s: Scenario) => boolean]> = [
    ['All households', () => true],
    ['Tight ($35–50 per person)', (s) => s.perPerson <= 50],
    ['Moderate ($51–67)', (s) => s.perPerson > 50 && s.perPerson <= 67],
    ['Comfortable ($68–85)', (s) => s.perPerson > 67],
  ];

  const lines: string[] = [];
  lines.push('# Planner results', '');
  lines.push(
    `Generated by \`pnpm --filter @meal-planner/api benchmark ${COUNT}\` on ${new Date().toISOString().slice(0, 10)}.`,
    '',
    `**Setup.** ${COUNT} random households (1–5 people; adults 1,800–2,600 and children 1,200–1,800`,
    'calories a day; 30% of people with one dietary restriction), each planned for a full week of',
    `breakfast, lunch and dinner from ${seedRecipes.length} curated recipes, using mock shelf prices modelled on`,
    'Kroger prices. Weekly budgets are $35–85 per 2,000-calorie person. Salt, pepper and olive oil are',
    'assumed to be in the pantry; every other ingredient is bought in whole packages. Calorie targets',
    'are 90% of daily needs. Each plan is compared with the greedy starting plan alone.',
    '',
  );

  for (const [label, filter] of bands) {
    const subset = rows.filter((r) => filter(r.s));
    if (!subset.length) continue;
    const g = metrics(
      subset.map((r) => r.greedy),
      subset.map((r) => r.s),
    );
    const f = metrics(
      subset.map((r) => r.full),
      subset.map((r) => r.s),
    );
    lines.push(`## ${label} (${subset.length})`, '');
    lines.push('| Metric | Greedy only | Greedy + local search |', '| --- | --- | --- |');
    lines.push(`| Plans within budget | ${pct(g.withinBudget)} | ${pct(f.withinBudget)} |`);
    lines.push(
      `| Average under budget (plans within budget) | ${pct(g.underBudget)} | ${pct(f.underBudget)} |`,
    );
    lines.push(
      `| Average calorie accuracy | ${pct(g.calorieAccuracy)} | ${pct(f.calorieAccuracy)} |`,
    );
    lines.push(`| Calories planned, share of target | ${pct(g.coverage)} | ${pct(f.coverage)} |`);
    lines.push(
      `| Plans within 15% of every person's target | ${pct(g.everyoneWithin15)} | ${pct(f.everyoneWithin15)} |`,
    );
    lines.push(`| Perishable waste, share of spend | ${pct(g.waste)} | ${pct(f.waste)} |`);
    lines.push(
      `| Different breakfasts per week | ${g.distinctBreakfasts.toFixed(1)} | ${f.distinctBreakfasts.toFixed(1)} |`,
    );
    lines.push(
      `| Different lunches per week (leftovers count as their dinner) | ${g.distinctLunches.toFixed(1)} | ${f.distinctLunches.toFixed(1)} |`,
    );
    lines.push(
      `| Leftover lunches per week | ${g.leftovers.toFixed(1)} | ${f.leftovers.toFixed(1)} |`,
    );
    lines.push(
      `| Average score (lower is better) | ${g.score.toFixed(1)} | ${f.score.toFixed(1)} |`,
    );
    lines.push(
      `| Planning time, median / 95th percentile | ${g.medianMs} / ${g.p95Ms} ms | ${f.medianMs} / ${f.p95Ms} ms |`,
    );
    lines.push('');
  }

  lines.push(...goalSection(goalScenarios, caloriesOnly, withMacros));

  lines.push(
    '## How to read this',
    '',
    '- **Calorie accuracy** is 1 − |planned − target| / target, summed over people. Everyone eats',
    '  exactly one serving of breakfast, lunch and dinner, plus 0–3 whole snack servings a day sized',
    '  to their own target. Children whose target is below what three meals provide land over it.',
    '- **Under budget** is (budget − cost) / budget. The planner trades leftover budget for variety and',
    '  less waste, so a high number is not the goal on its own.',
    '- **Macro accuracy** is 1 − |planned − target| / target for protein, carbs and fat, averaged',
    '  over the three and over people with a goal. Meals are shared, so the household gets the same',
    '  breakfast, lunch and dinner; only snack servings differ per person.',
    '- **Planning times** depend on the machine running the benchmark; compare them within one',
    '  run, not across runs.',
    '- **Waste** counts only perishable food left in opened packages; leftover rice or canned goods',
    '  carry over to next week.',
    '',
  );

  const out = path.resolve(__dirname, '../../../docs/planner-results.md');
  await writeFile(out, lines.join('\n'));
  console.info(`Wrote ${out}`);
  console.info(lines.slice(0, 30).join('\n'));
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
