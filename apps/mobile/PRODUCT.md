# Product

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

## Users

A shopper planning their household's groceries and meals for the week. They set a weekly budget and list who they are feeding, with each person's daily calorie target and diets, then shop from the resulting list at their nearby Kroger-family store (in person or as a pickup order).

The app is also a portfolio project, so recruiters and engineers reviewing the owner's work are a secondary audience for its screens, demo and screenshots.

## Product Purpose

Plan a household's week of breakfasts, lunches, dinners and snacks that stays at or under a grocery budget, using live prices from the shopper's chosen Kroger store, while landing close to each person's calorie target. Success is a week the household will actually eat, a total they can trust, and a shopping list that wastes little.

## Positioning

Prices come live from the shopper's own Kroger store, not estimates, and the planner treats the week as a constrained optimization: budget is a hard limit, calories are a target, and ingredient reuse, whole-package buying and pantry staples counted once are preferences. Most meal planners ignore real cost; most budget tools ignore nutrition.

## Operating Context

Used on an iPhone or Android phone, typically once a week when planning, then again in the store or when placing a pickup order. Kroger prices are cached for a day and show when they were last updated. Out-of-stock products get a substitute or the recipe is flagged.

## Capabilities and Constraints

- Weekly plan: 21 meals plus snacks, one serving per person, at or under budget.
- Swap any meal; every option shows the new "budget left" and "calories planned" before committing. Recipes that would go over budget are flagged, not hidden.
- Shopping list grouped by store section, with per-item Kroger prices, price per ounce and a total; "I have this" returns an item's price to the budget; Add to Kroger cart fills the kroger.com cart for pickup.
- Discover: recipe search (Spoonacular), saved recipes, a hand-curated Trending collection.
- Your own recipes: added by hand or from a pasted link, matched to store products, calories estimated from USDA data.
- TikTok creator credit: "Recipe by @creator" with the original video in TikTok's official embed player. Steps are in the app's own words. No scraping or automatic trend detection.
- Kroger-family stores only. Single local profile, no app accounts (Kroger sign-in is only for the cart). Expo / React Native, TypeScript.
- Terminology: "budget left", "calories planned", "swap", "I have this", "Trending".

## Brand Commitments

No tone of voice or brand rules beyond the existing name and screens (confirmed with the owner, 2026-12-12).

## Evidence on Hand

- App screenshots and demo: `docs/images/` (onboarding, week, swap, shopping, recipe, demo.gif).
- Measured planner results: `docs/planner-results.md` and `docs/measurements/` (for example 91.4% calorie accuracy and a 50.5% saving versus buying recipe by recipe). Quote only these measured numbers.
- No user testimonials, ratings or download counts exist; do not invent any.

## Product Principles

- The budget is a promise: never show a plan or swap that hides going over it.
- Show the numbers that matter at the moment of choice (budget left, calories planned, price and when it was updated).
- Respect real shopping: whole packages, pantry staples once, ingredients reused across meals.
- Credit creators openly and link back to them.
- Feel native on each phone: iOS on iPhone, Material on Android.
