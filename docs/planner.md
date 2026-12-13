# How the planner works

The planner (`packages/core/src/planner`) picks 21 recipes for a week (breakfast,
lunch and dinner for seven days). Everyone eats exactly one serving of each meal. It is
pure TypeScript with no I/O, so it runs the same on the server and in tests.

## The problem

|                              | Treated as      | How                                                                                                                                                                                                              |
| ---------------------------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Weekly budget                | Hard constraint | Over-budget plans get 1,000 points per dollar over, so any plan within budget beats any plan over it.                                                                                                            |
| Calorie targets              | Target          | Everyone eats one serving of each meal plus 0–3 whole snack servings a day, sized to their own target of 90% of daily calories × 7. Error is penalised at 3 points per percentage point.                         |
| Macro targets (optional)     | Target          | For people with a goal, the mean miss of protein, carbs and fat against their weekly targets is penalised at 2 points per percentage point, below calories. People without a goal are planned for calories only. |
| Dietary restrictions         | Hard constraint | A recipe is only eligible if it suits every member. Diet tags come from ingredient allergens.                                                                                                                    |
| No repeated dinners          | Hard constraint | Unless a diet leaves fewer than seven dinners; then repeats are allowed with a large penalty and a warning.                                                                                                      |
| Ingredient overlap and waste | Preference      | Perishable food left in opened packages costs 1 point per dollar. Sharing a bag of spinach between two recipes lowers waste and cost.                                                                            |
| Variety                      | Preference      | 1.5 points per repeated breakfast, 2 per repeated lunch, 0.5 per repeated snack.                                                                                                                                 |
| Leftover lunches             | Option          | A lunch can be the previous night's dinner, cooked as a double batch. 0.5 points each, so leftovers are used when they save money or waste.                                                                      |
| Spending less                | Tie-breaker     | 0.2 points per percentage point of the budget spent.                                                                                                                                                             |

All of this is one score (lower is better), computed by `evaluate()`. The weights live
in `DEFAULT_OPTIONS` and can be overridden per call.

## Cost model

Ingredient quantities are summed across every meal in the week **before** rounding up
to whole packages, which is what makes overlap pay off. Pantry staples are bought once
however much is used, and staples the household already owns cost nothing. Any other
product the shopper marks "I have this" on the shopping list (`onHand`) also costs
nothing for that week, so its price goes back into the budget, and a recipe whose only
unpriced ingredient is on hand stays eligible. Prices are integer cents.

## Servings and snacks

Everyone eats exactly one serving of breakfast, lunch and dinner, and each is cooked
for the number of people (twice that for a dinner that becomes the next day's lunch).
Portions are never scaled.

One serving of each meal gives about 1,400 calories a day, which is short for most
adults, and the same for everyone. So each day also has a snack recipe (apple with
peanut butter, hummus and carrots, hard-boiled eggs and so on), and each person eats a
**whole number of snack servings a day, from 0 to 3**, chosen to bring them closest to
their own target. A 2,600-calorie adult might get 3 snacks while a child gets none. The
snack is made in the total number of servings for the day.

If snacks push the plan over budget, they're dropped one at a time from whoever has
the most, because the budget is the hard constraint. A person still more than 15% off
target gets a warning such as "Meals and snacks cover 82% of Sam's calorie target."

## Goals and macros

Each person can pick a goal: **maintenance**, **cutting** or **bulking**
(`packages/core/src/goals.ts`). The calories they enter are their maintenance calories,
and the goal turns them into daily targets:

| Goal        | Calories    | Protein / carbs / fat split | Protein with a body weight |
| ----------- | ----------- | --------------------------- | -------------------------- |
| Maintenance | maintenance | 25% / 45% / 30%             | 0.8 g per lb               |
| Cutting     | 20% below   | 35% / 35% / 30%             | 1.0 g per lb               |
| Bulking     | 10% above   | 25% / 50% / 25%             | 0.8 g per lb               |

When a body weight is given, protein is set per pound and carbs and fat share the
calories left in the goal's carbs-to-fat ratio. Any number can be set by hand; if only
carbs or only fat is set, the other fills what's left. Weekly targets are daily × 7 ×
the 90% coverage, the same as calories.

The planner scores each person's macro error as the mean of
|planned − target| / target over protein, carbs and fat, each capped at 100% so a tiny
hand-set target can't swamp the score or outweigh the budget (a target of 0 g is
skipped), then averages over the people who have a goal. Snack servings are still chosen for
calories, so macros are steered by which recipes are picked. Meals are shared, so the
household eats the same breakfast, lunch and dinner and macros are matched on average;
individuals only differ through their snacks. A person whose plan covers less than 85%
of their protein target gets a warning, and so does anyone whose protein, carbs and fat
add up to more than 10% away from their calorie target (possible with numbers set by
hand or a heavy body weight).

The weight of 2 points per percentage point was chosen by planning the first 100
benchmark households with goals at each weight:

| Macro weight | Plans within budget | Calorie accuracy | Macro accuracy |
| ------------ | ------------------- | ---------------- | -------------- |
| 0 (ignore)   | 92.0%               | 92.6%            | 69.8%          |
| 1            | 92.0%               | 92.3%            | 75.4%          |
| **2**        | 92.0%               | 91.6%            | 78.2%          |
| 3            | 92.0%               | 91.0%            | 79.6%          |

The per-point weight is below calories (2 vs 3), but macro misses are larger than
calorie misses (around 23% against 9%), so in practice macros add more points to a
typical score than calories do. That is why calorie accuracy dips slightly when macros
are on.
These are general guidelines for meal planning, not medical or dietary advice.

## Search

1. **Greedy construction.** Dinners first (the tightest constraint), then lunches,
   then breakfasts. Each slot takes the recipe with the lowest marginal cost per
   calorie given what's already being bought, plus repeat penalties. Leftovers are
   considered for lunches. This takes about 1 ms.
2. **Local search.** Visit the 21 slots in random order and move each to whichever
   alternative recipe (or leftovers) lowers the score most. Then try **block moves**:
   replace every occurrence of one breakfast or lunch with another. Single-slot moves
   can't get rid of a product that several meals share, so on tight budgets they stall;
   block moves free whole packages. Repeat until nothing improves.
3. **Perturb and restart.** Randomly change 2–5 slots of the best plan and run local
   search again, six times, keeping the best. A seeded random number generator makes
   every run reproducible.

**A new week.** A new seed alone mostly reshuffles the same good recipes (two plans for
two people at $150 shared about 5 of 7 dinners). So "Plan a new week" sends a fresh seed
and the recipes of the week it replaces, and each meal that reuses one costs a small
penalty (4 points, about 1.3 percentage points of calorie accuracy). Leftover lunches
don't count as reuse, so a new week may lean on them slightly more. Budget still wins:
it's a preference, not a rule. Over 20 pairs of weeks at $150 for two, the new week
shared 0.1 of 7 dinners on average (was 5.1), every week stayed within budget, and
calorie error went from 0.7% to 0.8%. On tight budgets fewer cheap recipes exist, so
more repeat.

Evaluations are capped at 25,000 per plan; a plan typically takes 0.15–0.9 s.

## Trade-offs

- **Heuristic, not optimal.** An integer program could prove optimality but would need
  a solver dependency and is awkward with whole-package rounding.
  The heuristic is fast, explainable and good enough, and the benchmark measures it.
- **One meal for everyone.** Shared meals must suit every restriction, which keeps
  cooking realistic but shrinks the recipe pool for mixed-diet households.
- **One serving each is simple to follow but limits calorie accuracy.** The recipes
  give about 1,400–1,600 calories a day at one serving each, so most targets are
  undershot even with plenty of budget. See docs/planner-results.md.
- **The recipe set limits protein.** The curated recipes get about 20–23% of their
  calories from protein, so cutting targets (35%, or 1 g per lb) are hard to reach on
  any budget: with macro targets on, people cutting get about half their protein target
  and overshoot carbs. Adding high-protein recipes would help more than retuning the
  planner. It also means the protein warning fires for most people cutting with this
  catalog. See docs/planner-results.md.
- **Weights are judgement calls.** They were tuned by running the benchmark, for example
  raising the breakfast repeat penalty from 0.75 to 1.5 took plans from 1.9 to 3.2
  different breakfasts a week for a small rise in spend.

## Results

See [planner-results.md](planner-results.md), regenerated with
`pnpm --filter @meal-planner/api benchmark`.
