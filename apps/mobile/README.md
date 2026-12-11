# Mobile app

Expo (SDK 58) + React Native + TypeScript, using Expo Router. The app talks only to
our API and never holds Kroger credentials.

## Screens

Four tabs are always one tap away: **This week**, **Shopping list**, **Discover** and
**Household**.
Swapping a meal and viewing a recipe open on top and return with Back, so the
navigation stack never grows as you plan new weeks or edit the household.

| Route                | Screen                                                                                                                                                                                                                                                          |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/week` (tab)        | Week at a glance: 21 meals plus a daily snack (with who eats how many servings), "1 serving = X cal" with a plain amount for each, running budget left and calories planned, each person's snacks a day, warnings. "Plan a new week" replaces the plan in place |
| `/shopping` (tab)    | Shopping list grouped by store section, with per-item prices and price per oz or item, total, when prices were last updated, and **Add to Kroger cart** (signs in with Kroger once, then fills the kroger.com cart for pickup)                                  |
| `/discover` (tab)    | Search recipes from other websites through Spoonacular, optionally matching the household's diets. Saved recipes show before you search                                                                                                                         |
| `/setup` (tab)       | Weekly budget, household members (daily calories and diets), ZIP code and Kroger store, staples already in the pantry                                                                                                                                           |
| `/swap/[day]/[meal]` | Every recipe that fits the slot. Tap once to preview the new budget left and calories, tap again to swap. Over-budget recipes are flagged, not hidden                                                                                                           |
| `/recipe/[id]`       | Your serving ("1 1/2 cups · 300 cal"), nutrition per serving, ingredients, steps and creator credit                                                                                                                                                             |
| `/discover/[id]`     | A Spoonacular recipe, fetched live: serving calories, ingredients, steps, a link to the original site, a Save button and **Add to my week** (pick a day and meal)                                                                                               |

The household profile and current plan are saved on the phone (AsyncStorage). There
are no accounts in v1.

## Run it on your phone

1. Start the API on your computer (see the root README): `pnpm dev:api`.
2. Install **Expo Go** from the App Store or Google Play. It must support SDK 58.
3. From the repo root: `pnpm dev:mobile`, then scan the QR code with your phone's
   camera (iPhone) or with Expo Go (Android). Your phone and computer must be on the
   same Wi-Fi.

In development the app calls the API on the computer running Expo, port 3000. To use a
deployed API instead, set `EXPO_PUBLIC_API_URL` (for example in `apps/mobile/.env`).

If Expo Go reports a different SDK version, build a development build with
`npx expo run:ios` / `npx expo run:android`, or `eas build --profile development`.

## Tests

`pnpm --filter @meal-planner/mobile test` runs screen tests with React Native Testing
Library (v14, async rendering). The API, AsyncStorage and Expo Router are faked.
