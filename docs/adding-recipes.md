# Adding a recipe

Recipes live in `apps/api/src/seed-data/recipes.ts`; products in `products.ts` in the same folder.

1. **Make sure every ingredient has a product.** If not, add one to `products.ts`
   with its package size and unit (`g`, `ml` or `each`), store section, allergens it
   contains, and a typical shelf price for mock mode. Mark oils, salt and spices
   `staple: true` so they're bought once per plan.
2. **Add the recipe** with `r(...)`: id, name, meal type, servings, nutrition per
   serving `[calories, protein g, carbs g, fat g]`, prep minutes, steps in your own
   words, and ingredients as `[productId, quantity for the whole recipe in the
product's unit, display text]`.
3. **TikTok recipes:** after `r(...)`, add the credit and, if it belongs in the
   Trending collection, the flag:
   ```ts
   { ...r('creamy-pesto-pasta', /* ... */), creator: {
       handle: '@creatorname',
       profileUrl: 'https://www.tiktok.com/@creatorname',
       videoUrl: 'https://www.tiktok.com/@creatorname/video/1234567890123456789',
     }, isTrending: true }
   ```
   Steps must be in our own words; the app links to and embeds the original video.
4. Run `pnpm --filter @meal-planner/api test` to validate (known products, calories
   consistent with macros, credit URLs well formed), then `pnpm db:seed`. Seeding is
   idempotent, so re-running after edits is safe.

Diet tags are derived automatically from the products' allergens; there is nothing to
label by hand.
