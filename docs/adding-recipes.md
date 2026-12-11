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
3. **TikTok recipes:** write the recipe in our own words with `r(...)` as above, then
   credit the creator in `apps/api/src/seed-data/creators.ts`:
   ```ts
   {
     recipeId: 'creamy-pesto-pasta',
     handle: '@creatorname',
     videoUrl: 'https://www.tiktok.com/@creatorname/video/7301234567890123456',
     trending: true, // show it in the Trending collection on the Discover tab
   },
   ```
   Copy the link from the video's **Share > Copy link** on tiktok.com (the full
   `/@handle/video/<number>` form, not a `vm.tiktok.com` short link). The recipe page
   credits the creator, links to their profile, and plays the video in TikTok's
   official embed player; nothing is downloaded or scraped. Only credit a video you
   actually watched and based the recipe on.
4. Run `pnpm --filter @meal-planner/api test` to validate (known products, calories
   consistent with macros, credit URLs well formed), then `pnpm db:seed`. Seeding is
   idempotent, so re-running after edits is safe.

Diet tags are derived automatically from the products' allergens; there is nothing to
label by hand.
