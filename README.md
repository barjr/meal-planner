# Grocery Budget Meal Planner

[![CI](https://github.com/barjr/meal-planner/actions/workflows/ci.yml/badge.svg)](https://github.com/barjr/meal-planner/actions/workflows/ci.yml)

An iPhone and Android app that plans a household's week of breakfasts, lunches,
dinners and snacks **within a grocery budget**, using **live prices from the shopper's
nearby Kroger store**, while hitting each person's calorie target and respecting
dietary restrictions. Then it fills their Kroger cart for pickup.

<p align="center">
  <img src="docs/images/demo.gif" width="260" alt="Planning a week, swapping Saturday's dinner and opening the shopping list" />
</p>

<p align="center">
  <img src="docs/images/onboarding.png" width="170" alt="Welcome screen" />
  <img src="docs/images/week.png" width="170" alt="The week, one day at a time, with budget left and calories planned" />
  <img src="docs/images/swap.png" width="170" alt="Swapping a meal, with the new totals for each option" />
  <img src="docs/images/shopping.png" width="170" alt="Shopping list grouped by store section with Kroger prices" />
  <img src="docs/images/recipe.png" width="170" alt="A recipe with one serving's size and nutrition" />
</p>

**Stack:** Expo / React Native and TypeScript on the phone; Node, Express and
TypeScript on the server; PostgreSQL; a shared pure-TypeScript planning library; Jest
and React Native Testing Library; GitHub Actions; Render, Neon and EAS for hosting and
builds.

## What it does

- **Plans the week.** The shopper enters a weekly budget and their household: each
  person's daily calories and diets (vegetarian, vegan, gluten-, dairy-, nut-, pork- or
  shellfish-free). The planner picks 21 meals plus snacks that stay **at or under
  budget**, land close to each person's calorie target with **one serving per person**,
  **reuse ingredients** across meals, buy **whole packages**, and count **pantry
  staples once**.
- **Goals and macros.** Each person can pick a goal: maintain, cut or bulk. The goal
  sets their calorie target and daily protein, carbs and fat, either from their calories
  or per pound of an optional body weight, and any number can be edited. The planner
  aims for those macros, the week shows each person's progress against them, and swaps
  show how an option changes the week's protein.
- **Daily food log.** The Today tab shows what each person has eaten against their
  calorie and macro targets. Tap **I ate this** on a planned meal, or quick-add anything
  else. The log stays on the phone, like the household profile.
- **Live store prices.** Every ingredient is priced at the shopper's chosen Kroger store
  through Kroger's public API, cached for a day, with a substitute when something is
  out of stock.
- **Swap anything.** Tap a meal to see every recipe that fits, each with the new
  "budget left" and "calories planned" before you commit.
- **Shopping list and cart.** A list grouped by store section with per-item prices and
  price per ounce, and an **Add to Kroger cart** button that signs in with Kroger once
  and fills the kroger.com cart for pickup. Tap **I have this** on anything already at
  home: it leaves the total and the cart, and its price goes back into the budget.
- **Discover.** Search recipes from around the web (Spoonacular), save them, and add
  one to any meal: its ingredients are matched to products at your store and priced
  like the rest of the week.
- **Your own recipes.** Add a recipe by hand, or paste a link to one recipe and the app
  fills in its name, ingredients and servings. Each ingredient is matched to a product
  at your store, calories are estimated from USDA data, and the recipe joins the
  planner, swaps, shopping list and cart like any other.
- **Creator credits.** Recipes inspired by TikTok creators credit the creator and play
  their video in TikTok's official embed player; a hand-curated **Trending** collection
  sits on the Discover tab.

## Architecture

```mermaid
flowchart LR
  subgraph Phone["Phone (EAS build or Expo Go)"]
    M[Expo / React Native app]
  end
  subgraph Render["API on Render"]
    A[Express REST API] --> SP[Store planner]
    SP --> P[Planner]
    SP --> RS[RecipeSource]
    SP --> PS[PriceService]
    SP --> D[Discover: Spoonacular, 1 h cache]
    A -->|recipes, prices, search| RS & PS & D
    A --> C[Kroger cart: OAuth + PKCE]
    PS --> KC[KrogerClient]
  end
  DB[(Postgres on Neon:<br/>recipes, products,<br/>price cache, sessions)]
  RS --> DB
  PS --> DB
  C --> DB
  KC -->|client credentials| K[Kroger Products and Locations APIs]
  C -->|shopper sign-in| KC2[Kroger Cart API]
  D --> S[Spoonacular API]
  M -->|HTTPS, no secrets| A
  M -.->|embed player| T[TikTok]
  CORE[packages/core: diet rules, cost model, planner] -.-> P
  CORE -.-> M
```

- **Secrets stay on the server.** The Kroger client secret, shoppers' Kroger tokens and
  the Spoonacular key never reach the phone. The app holds only an opaque session id
  in secure storage.
- **`packages/core`** is pure TypeScript with no I/O: diet rules, the package-aware
  cost model and the planner. The API and the app share it, and it is the most heavily
  tested code (100% line coverage).
- **The store planner** (`apps/api/src/plans/storePlanner.ts`) plans, re-prices and
  costs meals at a store. It binds the store-agnostic planner in
  `core` to that store's recipes, prices and substitutes, adds any Discover recipes in
  the week, names recipes in planner errors and shapes results for the app. The
  `/plans`, `/plans/evaluate`, `/plans/swap-options` and `/recipes/:id/cost` routes
  only parse the request and call it, so its tests run with no database.
- **`KrogerClient`** has a live implementation and a mock one with the same
  interface, so everything runs and is testable without credentials.
- **`RecipeSource`** is the pluggable recipe interface for the planner. Our curated
  database implements it, and an in-memory adapter serves the seed data in tests.
  Spoonacular recipes come through a separate
  **`DiscoverSource`**, because Spoonacular's terms don't allow storing the ingredients
  and nutrition the planner needs. A Discover recipe added to a week is kept as its id
  only and priced live each time (see below).
- **User recipes** are stored in the same tables (`source = 'user'`), so the database
  `RecipeSource` serves them to the planner unchanged. Writes go through a separate
  **`UserRecipeStore`** interface, so read-only sources never have to fake writes.

```
apps/
  api/            REST API, migrations, seed data, Kroger and Spoonacular integration
  mobile/         Expo app: onboarding, week, swap, recipe, shopping list, Discover
  web/            Landing site: Next.js static export, Tailwind, shadcn/ui
packages/
  core/           Shared domain logic (no I/O)
docs/             Design notes, measurements and how-tos
GLOSSARY.md       Domain terms used across the code and docs
render.yaml       Render Blueprint for the API
```

## Key design decisions

| Decision                                                    | Why                                                                                                                                                                        |
| ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Money stored as integer cents                               | Summing many float prices drifts; cents are exact.                                                                                                                         |
| Recipe quantities in the product's own unit (g, ml or each) | Turns "how many packages?" into one division and a ceiling, with no unit-conversion bugs.                                                                                  |
| Diet tags derived from ingredient allergens                 | Recipes can't be mislabelled: adding bacon automatically makes a recipe not vegetarian and not pork-free.                                                                  |
| Shared meals must suit everyone                             | One meal per slot for the household keeps cooking realistic and the planner tractable.                                                                                     |
| Substitutes can't add allergens                             | Enforced by a test, so a stock-out can never break someone's diet.                                                                                                         |
| Read-through price cache, 24 h TTL per store                | Each product is fetched at most once a day per store, far below Kroger's limit of 10,000 product calls a day. If Kroger is down, older prices are served and marked stale. |
| Oats and soy sauce treated as containing gluten             | Most aren't certified gluten-free; erring safe matters for celiac users.                                                                                                   |

## The planner

Weekly planning is a constrained optimization problem: the budget is a hard
constraint, calories are a target, and ingredient overlap, low waste and variety are
preferences. The planner builds a greedy first plan, then improves it with local
search (single-meal swaps, block moves that consolidate a recipe, and leftover
lunches) plus seeded perturbation restarts. Everyone eats exactly one serving of each
meal, never a resized portion; each person also gets 0–3 whole snack servings a day,
sized to their own calorie target. A person can also pick a goal (maintenance,
cutting or bulking) that sets their calorie and protein/carbs/fat targets, and the
planner aims for those macros too. Details and
trade-offs: [docs/planner.md](docs/planner.md).

How a week gets planned, in order:

1. **Filter.** Keep recipes that suit every person's diets (derived from ingredient
   allergens) and whose ingredients are priced or substitutable at the store.
2. **Cost a week exactly.** Sum every ingredient across the week before rounding up to
   whole packages, buy staples once, and skip staples the household already has. This
   is what makes overlapping ingredients cheaper, and it's why the planner beats
   costing recipe by recipe.
3. **Greedy first plan.** Fill each slot with the recipe that adds the least to a
   weighted score: dollars over budget (heavily), calorie error, perishable waste,
   spend, and repeats.
4. **Local search.** Try single-meal swaps, moves that cook one recipe for several
   days, and leftover lunches; keep any change that lowers the score. Seeded random
   restarts escape local optima, with a cap on evaluations to bound time.
5. **Snacks last.** Give each person whole snack servings to close their calorie gap,
   trimming from whoever has the most while the plan is over budget.

**Measured on 300 random households** (1–5 people, budgets of $35–85 per person per
week, 30% of people with a dietary restriction, mock shelf prices; full tables in
[docs/planner-results.md](docs/planner-results.md)):

|                                  | Greedy only | Greedy + local search |
| -------------------------------- | ----------- | --------------------- |
| Plans within budget              | 76.3%       | **90.7%**             |
| Calorie accuracy                 | 87.4%       | **91.4%**             |
| Perishable waste, share of spend | 12.3%       | **9.6%**              |
| Different lunches per week       | 5.5         | **6.3**               |
| Median planning time             | 1 ms        | 158 ms                |

With a moderate budget ($51–67 per person), 97.8% of plans fit the budget with 92.9%
calorie accuracy; with $68 or more, 100% fit with 97.3% accuracy. Snacks raised
accuracy from 76.3% when everyone ate only one serving of three meals. Plans that fit
come in 16.0% under budget on average.

## Measured results

Every number below comes from a script in this repo with fixed seeds, so anyone can
re-run it and compare versions. The planner and savings scripts use the same 300 random
households. Measured on commit `0175ee9` (snacks sized to each person's target); the
macro accuracy row was added with goals and macro targets.

| What                                     | Result                                                                          | Reproduce                                 |
| ---------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------- |
| Plans within budget                      | **90.7%** (greedy alone 76.3%, random diet-safe week 33.0%)                     | `pnpm measure:planner`                    |
| Calorie accuracy                         | **91.4%** (greedy alone 87.4%, random week 70.0%)                               | `pnpm measure:planner`                    |
| Macro accuracy, people with a goal       | **77.1%** (68.9% when the planner ignores macros); 90.0% of plans within budget | `pnpm measure:planner`                    |
| Perishable waste, share of spend         | **9.6%** (greedy alone 12.3%, random week 26.8%)                                | `pnpm measure:planner`, `measure:savings` |
| Saving vs. buying recipe by recipe       | **50.5%**, $119 a week for the average household                                | `pnpm measure:savings`                    |
| Error avoided by whole-package pricing   | Per-serving costing would understate the bill by **30.2%** ($32 a week)         | `pnpm measure:savings`                    |
| Kroger requests saved by the price cache | **97.4%** fewer (1,446 to 38 over a simulated month of daily use)               | `BENCH_DATABASE_URL=… pnpm measure:api`   |
| API latency, warm cache                  | Plan a week p50 149 ms / p95 498 ms; swap or re-price p50 8 ms / p95 10 ms      | `BENCH_DATABASE_URL=… pnpm measure:api`   |
| Tests and coverage                       | **633 tests**, 96.1% line coverage (planner and cost model 100%)                | `TEST_DATABASE_URL=… pnpm measure:tests`  |

Full tables and method: [planner](docs/planner-results.md),
[savings and price accuracy](docs/measurements/savings.md),
[API and cache](docs/measurements/api.md), [tests](docs/measurements/tests.md).
`measure:api` wipes the database it is given, so point it at a scratch database
(for example `postgres://planner:planner@localhost:5432/meal_planner_bench`). It uses
mock Kroger mode and no Kroger quota.

## Deploying

The API runs on Render's free plan with a free Neon Postgres, and the app is built with
EAS. Step-by-step setup, including the secrets to enter and the Kroger redirect URI:
[docs/deploy.md](docs/deploy.md).

The landing site in `apps/web` is a static export (`pnpm --filter @meal-planner/web build`
writes `apps/web/out/`), so any static host serves it for free. See
[apps/web/README.md](apps/web/README.md).

## Running locally

Requirements: Node 22, pnpm 10, and PostgreSQL 16 (Docker or a local install).

```bash
pnpm install

# 1. Start Postgres (or use your own and set DATABASE_URL)
docker compose up -d

# 2. Configure the API (mock Kroger mode works with no credentials)
cp apps/api/.env.example apps/api/.env

# 3. Create tables and load the 85 products and 75 recipes
pnpm db:seed

# 4. Start the API on http://localhost:3000
pnpm dev:api
```

Try it (plan a week for two at the mock store):

```bash
curl -X POST localhost:3000/plans -H 'Content-Type: application/json' -d '{
  "locationId": "MOCK-001", "budgetCents": 12000,
  "members": [{"name": "Sam", "dailyCalories": 2200},
              {"name": "Alex", "dailyCalories": 1800, "restrictions": ["vegetarian"]}]
}'
```

More requests:

```bash
curl localhost:3000/health
curl "localhost:3000/stores?zip=45202"
curl "localhost:3000/recipes?mealType=dinner&diets=vegetarian,gluten-free"
curl "localhost:3000/recipes/lentil-soup"
curl "localhost:3000/prices?locationId=MOCK-001&productIds=avocado,spinach-baby"
# What one recipe costs at a store, in whole packages:
curl "localhost:3000/recipes/turkey-chili/cost?locationId=MOCK-001&servings=8"
# MOCK-002 has gaps: kale isn't carried (spinach substitutes), avocados are out of stock (flagged)
curl "localhost:3000/recipes/black-bean-tacos/cost?locationId=MOCK-002"
```

### Running the app on your phone

With the API running, start Expo and scan the QR code with Expo Go (SDK 58):

```bash
pnpm dev:mobile
```

Your phone and computer need to be on the same Wi-Fi. Details in
[apps/mobile/README.md](apps/mobile/README.md).

### Switching to live Kroger prices

1. Register an app at [developer.kroger.com](https://developer.kroger.com) (Production
   environment) with access to the Products and Locations APIs.
2. In `apps/api/.env` set `KROGER_MODE=live`, `KROGER_CLIENT_ID` and
   `KROGER_CLIENT_SECRET`. `.env` is git-ignored; never commit it.
3. Map our products to real Kroger products, with a human check:
   ```bash
   pnpm --filter @meal-planner/api kroger:map suggest <locationId>
   # check apps/api/product-mapping.json: "chosen" defaults to the cheapest candidate
   pnpm --filter @meal-planner/api kroger:map apply
   ```
   The script compares up to 10 candidates per product at that store by price per
   ounce, fluid ounce or item, lists them cheapest first, and picks the cheapest by
   default (usually the store brand). Check that the chosen size matches our package
   size before applying. Until a product is mapped, live mode reports it as `unmapped`.
   The shopping list shows each item's price per unit so shoppers can compare on the shelf.

### Turning on the Discover tab (Spoonacular)

1. Get an API key at [spoonacular.com/food-api](https://spoonacular.com/food-api). The
   free plan gives 50 points a day, roughly 40 searches or recipe views.
2. Add `SPOONACULAR_API_KEY=...` to `apps/api/.env` and restart the API. The key stays
   on the server; the app only talks to our API.

Without a key, Discover says it isn't set up. Spoonacular's terms allow storing only a
recipe's id, title and image URL, so recipes are fetched live every time, saved
recipes keep just those three fields, each recipe credits and links its original
site, and the app links back to Spoonacular as the free plan requires.

**Adding a Discover recipe to the week.** The plan stores only
`spoonacular:<meal>:<id>`. Whenever that week is priced, the server looks the recipe up
again (kept in memory for at most an hour, Spoonacular's limit) and matches each
ingredient to a product at the shopper's store: one of our own priced products first,
then the cheapest match by unit price from a live Kroger search. Ingredients that match
nothing are left out of the total and listed on the week screen. On the phone, a week
with Discover recipes is saved as recipe ids only and priced again when the app opens.
Each Discover recipe costs about one Spoonacular point per hour of use.

### Adding your own recipes

On the Discover tab, **My recipes → Add a recipe** opens a form. Either paste a link to
one recipe and tap **Import**, or type the recipe in. **Check ingredients** shows the
product each line will be bought as at your store and an estimated calorie count; save,
and the recipe is in the planner and swaps.

- **Import from link reads one page the user pasted, and nothing else.** It reads the
  page's [schema.org Recipe](https://schema.org/Recipe) data and keeps only facts: the
  name, ingredient list, servings and time, plus the page's address and site name. The
  site's instructions, descriptions and photos are never stored; the recipe screen
  links to the original page ("View full recipe on ...") for the steps. There is no
  crawling, bulk import or seeding from other sites.
- **The server fetches the link safely.** Only `http`/`https` on the standard ports,
  every address the hostname resolves to is checked at connect time (no localhost,
  private, link-local or cloud metadata addresses), redirects are re-checked hop by
  hop, and pages are capped at 3 MB and 8 seconds.
- **Ingredients become products** the same way Discover recipes do: each line is parsed
  ("1 (15 oz) can black beans" is 15 oz of black beans), matched to one of our priced
  products, else to the cheapest fitting product from a live Kroger search, which is
  saved so the price cache keeps it fresh. Lines that match nothing are listed on the
  recipe as not on the shopping list.
- **Calories and macros** are estimated per serving from
  [USDA FoodData Central](https://fdc.nal.usda.gov/) (Foundation and SR Legacy foods,
  per 100 g) and the rough weight of each line. Enter calories by hand to override.
  Get a free key at [fdc.nal.usda.gov/api-key-signup](https://fdc.nal.usda.gov/api-key-signup)
  and set `USDA_API_KEY` in `apps/api/.env`; without one, calories must be entered.

### Turning on "Add to Kroger cart"

The shopping list's **Add to Kroger cart** button signs the shopper in with Kroger
once, then puts every item (minus pantry staples and anything marked "I have this") in
their kroger.com cart for pickup. They choose a pickup time and pay on kroger.com. In mock mode the
whole flow runs without Kroger, with a pretend cart.

1. At [developer.kroger.com](https://developer.kroger.com), open your app and make
   sure the **Cart** and **Identity (Profile)** APIs are turned on, next to Products
   and Locations.
2. Add a **redirect URI** for your app: this server's `/kroger/callback`, for example
   `http://localhost:3000/kroger/callback` while developing. Kroger sends shoppers back
   there after they sign in, so it must be reachable from the phone; for a phone on
   Wi-Fi use your computer's address or an HTTPS tunnel instead of `localhost`.
3. Put the same URL in `apps/api/.env` as `KROGER_REDIRECT_URI` and restart the API.

Kroger's tokens stay on the server (in `kroger_sessions`, keyed by a hashed session
id). The app only holds that session id, in the phone's secure storage, and gets it
through a one-time code so it never appears in a browser URL.

## API

| Method and path                                  | Description                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /health`                                    | Status and Kroger mode                                                                                                                                                                                                                                                                                                                                 |
| `GET /stores?zip=45202&limit=10`                 | Kroger-family stores near a ZIP code                                                                                                                                                                                                                                                                                                                   |
| `GET /recipes?mealType=&diets=a,b&trending=true` | Recipe summaries with derived diet tags; `origin=user` lists only the user's own recipes                                                                                                                                                                                                                                                               |
| `POST /recipes/import`                           | Read one pasted recipe link (`url`): name, ingredient lines, servings, time and source. Nothing is saved                                                                                                                                                                                                                                               |
| `POST /recipes/preview`                          | For `locationId`, `servings` and `ingredients` (lines): the product each line matches at the store, lines not found, and estimated nutrition per serving                                                                                                                                                                                               |
| `POST /recipes`                                  | Save a user recipe: `locationId`, `name`, `mealType`, `servings`, `ingredients`, optional `steps`, `prepMinutes`, `nutrition` (else estimated) and `link` (imported recipes; their steps are never stored)                                                                                                                                             |
| `DELETE /recipes/:id`                            | Delete one of the user's own recipes (403 for curated ones)                                                                                                                                                                                                                                                                                            |
| `GET /recipes/:id`                               | Full recipe: ingredients, steps, nutrition per serving, creator credit                                                                                                                                                                                                                                                                                 |
| `GET /prices?locationId=&productIds=a,b`         | Prices at a store with status `ok`, `substituted`, `unavailable` or `unmapped`, plus `fetchedAt` and `stale`                                                                                                                                                                                                                                           |
| `GET /recipes/:id/cost?locationId=&servings=`    | Cost to cook a recipe: whole packages, staples once, substitutes applied, unavailable items flagged, and `pricesAsOf`                                                                                                                                                                                                                                  |
| `POST /plans`                                    | Plan a week. Body: `locationId`, `budgetCents`, `members` (`name`, `dailyCalories`, `restrictions`), optional `ownedStaples`, `onHand` (product ids already at home this week), `seed` and `avoidRecipeIds` (the replaced week's recipes, which a new week leans away from). Returns meals, calories per person and a shopping list grouped by section |
| `POST /plans/evaluate`                           | Re-score a user-edited plan (`selection`), which may include Discover recipes; `notPriced` lists their ingredients missing at the store                                                                                                                                                                                                                |
| `POST /plans/swap-options`                       | Every recipe for one slot with the resulting cost, budget left and calories; over-budget options are flagged, not hidden                                                                                                                                                                                                                               |
| `GET /discover?query=&diets=&offset=`            | Search Spoonacular recipes (10 per page), filtered by diet tags. 503 when no key is set                                                                                                                                                                                                                                                                |
| `GET /discover/:id`                              | One Spoonacular recipe, fetched live: servings, calories per serving, ingredients, steps, source name and link                                                                                                                                                                                                                                         |
| `GET /kroger/connect?returnTo=`                  | Start Kroger sign-in; redirects to Kroger, then back into the app with a one-time code                                                                                                                                                                                                                                                                 |
| `GET /kroger/callback`                           | Where Kroger returns the shopper (the registered redirect URI)                                                                                                                                                                                                                                                                                         |
| `POST /kroger/session`                           | Swap the one-time code for a session id                                                                                                                                                                                                                                                                                                                |
| `GET /kroger/session`, `DELETE /kroger/session`  | Check or end a Kroger sign-in (session id as a Bearer token)                                                                                                                                                                                                                                                                                           |
| `POST /cart`                                     | Add `items` (`productId`, `quantity`) to the shopper's Kroger cart for pickup; lists products not yet matched to Kroger                                                                                                                                                                                                                                |

## Testing

```bash
pnpm lint        # ESLint + Prettier
pnpm typecheck   # strict TypeScript across the workspace
TEST_DATABASE_URL=postgres://planner:planner@localhost:5432/meal_planner_test pnpm test
```

633 tests today: the planner, cost model and diet rules in `core`, the store planner
(planning, re-pricing, swaps, Discover recipes and recipe costs, on in-memory adapters
with no database), the price cache and substitution logic, the live Kroger client
against a scripted fake (auth, token refresh, batching, response parsing), seed data
validation (every ingredient mapped, calories consistent with macros, diet coverage),
HTTP integration tests against real Postgres, and mobile screen tests with React Native
Testing Library. Without `TEST_DATABASE_URL` the integration suite is skipped. GitHub
Actions runs everything on every push.

Recipe coverage per diet (`pnpm --filter @meal-planner/api recipes:coverage`):

| Diet           | Breakfast | Lunch | Dinner | Snack |
| -------------- | --------- | ----- | ------ | ----- |
| (none)         | 17        | 20    | 29     | 9     |
| vegetarian     | 14        | 13    | 12     | 9     |
| vegan          | 5         | 5     | 8      | 6     |
| gluten-free    | 7         | 8     | 14     | 8     |
| dairy-free     | 8         | 9     | 21     | 7     |
| nut-free       | 14        | 19    | 28     | 7     |
| pork-free      | 16        | 20    | 28     | 9     |
| shellfish-free | 17        | 20    | 27     | 9     |

## Recipes and credits

Recipes are written in our own words with nutrition per serving estimated from USDA
FoodData Central. See [docs/adding-recipes.md](docs/adding-recipes.md) to add one.

TikTok credits are curated by hand in `apps/api/src/seed-data/creators.ts`: a recipe id,
the creator's handle and the video's link. Nothing is scraped or downloaded. The
recipe page credits the creator, links to their profile and plays the video in
[TikTok's official embed player](https://developers.tiktok.com/doc/embed-player);
`trending: true` adds the recipe to the Trending collection on the Discover tab.
