import { MEAL_TYPES, type Nutrition, type Product } from '@meal-planner/core';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import { KrogerProductFinder } from '../discover/plannerRecipes';
import type { KrogerClient } from '../kroger';
import { loadStoreCatalog } from '../plans/storePlanner';
import type { PriceService } from '../prices/priceService';
import type { RecipeSource, UserRecipeStore } from '../recipes/recipeSource';
import { buildIngredients, type BuiltIngredients } from './buildRecipe';
import {
  estimateNutrition,
  NutritionUnavailableError,
  type FoodLookup,
  type NutritionEstimate,
} from './nutrition';
import { extractRecipe, RecipeImportError } from './recipeImport';
import { validatePublicUrl, type FetchPage } from './safeFetch';

/**
 * The user's own recipes: add one by hand, or paste ONE link and import its facts.
 *
 *   POST   /recipes/import   { url }                 -> a draft to review (nothing saved)
 *   POST   /recipes/preview  { locationId, ... }     -> product matches and nutrition
 *   POST   /recipes          { locationId, ... }     -> saves, returns the recipe
 *   DELETE /recipes/:id                              -> only the user's own recipes
 *
 * Saved recipes are ordinary database recipes (source = 'user'), so the planner, swaps,
 * shopping list and cart use them like any curated recipe.
 */

export interface UserRecipeDeps {
  recipes: RecipeSource;
  prices: PriceService;
  products: { byIds(ids: readonly string[]): Promise<Product[]> };
  kroger: Pick<KrogerClient, 'searchProducts'>;
  store: UserRecipeStore;
  /** USDA lookup for calorie estimates; null when no key is configured. */
  foods: FoodLookup | null;
  fetchPage: FetchPage;
}

const locationId = z.string().min(1).max(32);
const ingredientLines = z
  .array(z.string().trim().max(200))
  .transform((lines) => lines.filter(Boolean))
  .pipe(z.array(z.string()).min(1, 'Add at least one ingredient').max(60));
const servings = z.number().int().min(1).max(40);

const importBody = z.object({ url: z.string().trim().min(1).max(2000) });

const previewBody = z.object({ locationId, servings, ingredients: ingredientLines });

const nutrition = z.object({
  calories: z.number().int().min(1).max(3000),
  // Macros left out are filled from the estimate when there is one, else 0.
  proteinG: z.number().min(0).max(500).optional(),
  carbsG: z.number().min(0).max(1000).optional(),
  fatG: z.number().min(0).max(500).optional(),
});

const createBody = z.object({
  locationId,
  name: z.string().trim().min(1).max(120),
  mealType: z.enum(MEAL_TYPES),
  servings,
  servingSize: z.string().trim().max(60).nullish(),
  prepMinutes: z.number().int().min(0).max(1440).default(0),
  steps: z.array(z.string().trim().min(1).max(1000)).max(40).default([]),
  ingredients: ingredientLines,
  /** Leave out to estimate from the ingredients. */
  nutrition: nutrition.optional(),
  /** Set for imported recipes: where the full recipe lives. */
  link: z
    .object({
      url: z.string().trim().max(2000),
      siteName: z.string().trim().min(1).max(80),
    })
    .nullish(),
});

const route =
  (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };

export function userRecipesRouter(deps: UserRecipeDeps): express.Router {
  const router = express.Router();
  const finder = new KrogerProductFinder(deps.kroger);

  const match = async (lines: string[], location: string): Promise<BuiltIngredients> => {
    const catalog = await loadStoreCatalog(deps, location);
    const priced = [...catalog.products.values()].filter((p) => catalog.prices.has(p.id));
    return buildIngredients(lines, { priced, finder, locationId: location });
  };

  const estimate = async (built: BuiltIngredients, n: number): Promise<NutritionEstimate> => {
    if (!deps.foods) throw new NutritionUnavailableError('Calorie estimates aren’t set up.');
    return estimateNutrition(
      built.matches.filter((m) => !m.skipped).map((m) => m.parsed),
      n,
      deps.foods,
    );
  };

  const present = (built: BuiltIngredients) =>
    built.matches.map((m) => ({
      line: m.line,
      name: m.parsed.name,
      product: m.product,
      quantity: m.quantity,
      skipped: m.skipped,
    }));

  router.post(
    '/recipes/import',
    route(async (req, res) => {
      const { url } = importBody.parse(req.body);
      const page = await deps.fetchPage(url);
      res.json({ draft: extractRecipe(page.html, page.finalUrl) });
    }),
  );

  router.post(
    '/recipes/preview',
    route(async (req, res) => {
      const body = previewBody.parse(req.body);
      const built = await match(body.ingredients, body.locationId);
      let estimateResult: NutritionEstimate | null = null;
      let nutritionError: string | null = null;
      try {
        estimateResult = await estimate(built, body.servings);
      } catch (err) {
        if (!(err instanceof NutritionUnavailableError)) throw err;
        nutritionError = err.message;
      }
      res.json({
        ingredients: present(built),
        unpriced: built.unpriced,
        nutrition: estimateResult?.perServing ?? null,
        notCounted: estimateResult?.notCounted ?? [],
        nutritionError,
      });
    }),
  );

  router.post(
    '/recipes',
    route(async (req, res) => {
      const body = createBody.parse(req.body);
      const link = body.link
        ? { url: validatePublicUrl(body.link.url).toString(), siteName: body.link.siteName }
        : null;
      const built = await match(body.ingredients, body.locationId);
      if (built.ingredients.length === 0) {
        return res.status(422).json({
          error:
            'None of these ingredients matched a product at your store, so it can’t be priced.',
        });
      }
      let n: Nutrition;
      if (!body.nutrition) {
        const est = await estimate(built, body.servings);
        if (est.perServing.calories <= 0) {
          return res
            .status(422)
            .json({ error: 'We couldn’t estimate calories for this recipe. Enter them by hand.' });
        }
        n = est.perServing;
      } else {
        const given = body.nutrition;
        const missingMacros = [given.proteinG, given.carbsG, given.fatG].some(
          (v) => v === undefined,
        );
        const est = missingMacros
          ? await estimate(built, body.servings).catch((err: unknown) => {
              if (err instanceof NutritionUnavailableError) return null;
              throw err;
            })
          : null;
        n = {
          calories: given.calories,
          proteinG: given.proteinG ?? est?.perServing.proteinG ?? 0,
          carbsG: given.carbsG ?? est?.perServing.carbsG ?? 0,
          fatG: given.fatG ?? est?.perServing.fatG ?? 0,
        };
      }
      const id = await deps.store.create({
        name: body.name,
        mealType: body.mealType,
        servings: body.servings,
        servingSize: body.servingSize ?? null,
        nutrition: n,
        nutritionEstimated: !body.nutrition,
        prepMinutes: body.prepMinutes,
        // An imported recipe's steps live on the original site; never store them.
        steps: link ? [] : body.steps,
        ingredients: built.ingredients,
        unpricedIngredients: built.unpriced,
        link,
        newProducts: built.newProducts,
      });
      res.status(201).json({ recipe: await deps.recipes.get(id) });
    }),
  );

  router.delete(
    '/recipes/:id',
    route(async (req, res) => {
      const id = String(req.params.id);
      const recipe = await deps.recipes.get(id);
      if (!recipe) return res.status(404).json({ error: 'Recipe not found' });
      if (recipe.origin !== 'user')
        return res.status(403).json({ error: 'Only recipes you added can be deleted.' });
      await deps.store.remove(id);
      res.status(204).end();
    }),
  );

  return router;
}

/** Maps this feature's errors to responses; returns false for anything else. */
export function handleUserRecipeError(err: unknown, res: Response): boolean {
  if (err instanceof RecipeImportError) {
    res.status(422).json({ error: err.message });
    return true;
  }
  if (err instanceof NutritionUnavailableError) {
    res.status(503).json({
      error: `${err.message} Enter calories per serving by hand.`,
    });
    return true;
  }
  return false;
}
