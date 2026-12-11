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
import {
  createRandom,
  planWeek,
  type DietTag,
  type HouseholdMember,
  type PlanResult,
} from '@meal-planner/core';
import { seedProducts, seedRecipes } from '../src/seed-data';

const COUNT = Number(process.argv[2] ?? 300);
const SEED = 2026;
/** Assumed already in every kitchen; other staples are bought. */
const OWNED_STAPLES = ['salt', 'black-pepper', 'olive-oil'];

const products = new Map(seedProducts.map((p) => [p.id, p]));
const prices = new Map(seedProducts.map((p) => [p.id, p.mockPriceCents]));
const random = createRandom(SEED);

const pick = <T>(weighted: Array<[T, number]>): T => {
  let r = random() * weighted.reduce((s, [, w]) => s + w, 0);
  for (const [v, w] of weighted) if ((r -= w) <= 0) return v;
  return weighted[weighted.length - 1]![0];
};
const between = (lo: number, hi: number, step: number) =>
  lo + step * Math.floor(random() * ((hi - lo) / step + 1));

interface Scenario {
  members: HouseholdMember[];
  budgetCents: number;
  /** Budget per 2,000-calorie person, in dollars, before rounding. */
  perPerson: number;
}

function scenario(): Scenario {
  const size = pick([
    [1, 25],
    [2, 30],
    [3, 20],
    [4, 17],
    [5, 8],
  ]);
  const members: HouseholdMember[] = Array.from({ length: size }, (_, i) => {
    const child = i >= 2 && random() < 0.6;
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
  return { members, perPerson, budgetCents: Math.round(perPerson * equivalents * 100) };
}

interface Row {
  s: Scenario;
  greedy: PlanResult;
  full: PlanResult;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const pct = (x: number, digits = 1) => `${(x * 100).toFixed(digits)}%`;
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

  lines.push(
    '## How to read this',
    '',
    '- **Calorie accuracy** is 1 − |planned − target| / target, summed over people. Everyone eats',
    '  exactly one serving of each meal, so the whole household gets the same calories and the planner',
    '  can only close the gap by choosing recipes. A child and an adult cannot both be on target.',
    '- **Under budget** is (budget − cost) / budget. The planner trades leftover budget for variety and',
    '  less waste, so a high number is not the goal on its own.',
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
