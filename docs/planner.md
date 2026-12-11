# How the planner works

The planner (`packages/core/src/planner`) picks 21 recipes for a week (breakfast,
lunch and dinner for seven days) and decides how big everyone's portions are. It is
pure TypeScript with no I/O, so it runs the same on the server and in tests.

## The problem

|                              | Treated as      | How                                                                                                                                                                          |
| ---------------------------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Weekly budget                | Hard constraint | Over-budget plans get 1,000 points per dollar over, so any plan within budget beats any plan over it. If full portions don't fit, portions shrink before the plan goes over. |
| Calorie targets              | Target          | Each person's portion is sized so their week of meals hits 90% of their daily calories × 7. Error is penalised at 3 points per percentage point.                             |
| Dietary restrictions         | Hard constraint | A recipe is only eligible if it suits every member. Diet tags come from ingredient allergens.                                                                                |
| No repeated dinners          | Hard constraint | Unless a diet leaves fewer than seven dinners; then repeats are allowed with a large penalty and a warning.                                                                  |
| Ingredient overlap and waste | Preference      | Perishable food left in opened packages costs 1 point per dollar. Sharing a bag of spinach between two recipes lowers waste and cost.                                        |
| Variety                      | Preference      | 1.5 points per repeated breakfast, 2 per repeated lunch.                                                                                                                     |
| Leftover lunches             | Option          | A lunch can be the previous night's dinner, cooked as a double batch. 0.5 points each, so leftovers are used when they save money or waste.                                  |
| Spending less                | Tie-breaker     | 0.2 points per percentage point of the budget spent.                                                                                                                         |

All of this is one score (lower is better), computed by `evaluate()`. The weights live
in `DEFAULT_OPTIONS` and can be overridden per call.

## Cost model

Ingredient quantities are summed across every meal in the week **before** rounding up
to whole packages, which is what makes overlap pay off. Pantry staples are bought once
however much is used, and staples the household already owns cost nothing. Prices are
integer cents.

## Portions

For each person, `portion = target calories ÷ calories in the week's recipes (per
serving)`, clamped to 0.75–2 servings per meal. A meal is cooked for the sum of
everyone's portions, so a child eating 0.7 servings costs less than an adult eating
1.3. If the full-portion plan is over budget, all portions are scaled down together
(binary search, never below 60%) until it fits, and the plan says so.

When the user edits a plan or browses swaps, portions stay at the scale the planner
chose. A pricier swap then shows up as over budget, flagged, instead of quietly
shrinking everyone's dinner.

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

Evaluations are capped at 25,000 per plan; a plan typically takes 0.15–0.9 s.

## Trade-offs

- **Heuristic, not optimal.** An integer program could prove optimality but would need
  a solver dependency and is awkward with whole-package rounding and portion scaling.
  The heuristic is fast, explainable and good enough, and the benchmark measures it.
- **One meal for everyone.** Shared meals must suit every restriction, which keeps
  cooking realistic but shrinks the recipe pool for mixed-diet households.
- **Portion scaling makes calorie accuracy easy when money allows.** Accuracy is mostly
  a measure of how often the budget forces smaller portions.
- **Weights are judgement calls.** They were tuned by running the benchmark, for example
  raising the breakfast repeat penalty from 0.75 to 1.5 took plans from 1.9 to 3.2
  different breakfasts a week for a small rise in spend.

## Results

See [planner-results.md](planner-results.md), regenerated with
`pnpm --filter @meal-planner/api benchmark`.
