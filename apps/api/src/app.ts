import {
  buildShoppingList,
  DIET_TAGS,
  MEAL_TYPES,
  type DietTag,
  type Product,
  type ProductPrice,
} from '@meal-planner/core';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z, ZodError } from 'zod';
import { KrogerApiError, type KrogerClient } from './kroger';
import type { PriceService } from './prices/priceService';
import type { RecipeSource } from './recipes/recipeSource';

export interface AppDeps {
  kroger: KrogerClient;
  recipes: RecipeSource;
  prices: PriceService;
  products: { byIds(ids: readonly string[]): Promise<Product[]> };
  krogerMode: 'mock' | 'live';
}

const csv = <T extends z.ZodTypeAny>(item: T) =>
  z
    .string()
    .optional()
    .transform((s) =>
      s
        ? s
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean)
        : [],
    )
    .pipe(z.array(item));

const storesQuery = z.object({
  zip: z.string().regex(/^\d{5}$/, 'zip must be a 5-digit US ZIP code'),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

const recipesQuery = z.object({
  mealType: z.enum(MEAL_TYPES).optional(),
  diets: csv(z.enum(DIET_TAGS)),
  trending: z.enum(['true', 'false']).optional(),
});

const locationId = z.string().min(1).max(32);

const pricesQuery = z.object({
  locationId,
  productIds: csv(z.string().min(1)).refine((a) => a.length > 0 && a.length <= 200, {
    message: 'productIds must list 1 to 200 ids',
  }),
});

const costQuery = z.object({
  locationId,
  servings: z.coerce.number().int().min(1).max(40).optional(),
});

/** Wraps async handlers so rejected promises reach the error middleware. */
const route =
  (fn: (req: Request, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => {
    fn(req, res).catch(next);
  };

export function createApp(deps: AppDeps): express.Express {
  const app = express();
  app.disable('x-powered-by');

  app.get('/health', (_req, res) => {
    res.json({ ok: true, krogerMode: deps.krogerMode });
  });

  app.get(
    '/stores',
    route(async (req, res) => {
      const { zip, limit } = storesQuery.parse(req.query);
      res.json({ stores: await deps.kroger.findStores(zip, limit) });
    }),
  );

  app.get(
    '/recipes',
    route(async (req, res) => {
      const q = recipesQuery.parse(req.query);
      const recipes = await deps.recipes.list({
        mealType: q.mealType,
        diets: q.diets as DietTag[],
        trendingOnly: q.trending === 'true',
      });
      res.json({ recipes });
    }),
  );

  app.get(
    '/recipes/:id',
    route(async (req, res) => {
      const recipe = await deps.recipes.get(String(req.params.id));
      if (!recipe) return res.status(404).json({ error: 'Recipe not found' });
      res.json({ recipe });
    }),
  );

  app.get(
    '/prices',
    route(async (req, res) => {
      const q = pricesQuery.parse(req.query);
      const known = await deps.products.byIds(q.productIds);
      const unknown = q.productIds.filter((id) => !known.some((p) => p.id === id));
      if (unknown.length)
        return res.status(400).json({ error: `Unknown products: ${unknown.join(', ')}` });
      res.json({
        locationId: q.locationId,
        prices: await deps.prices.getPrices(q.locationId, q.productIds),
      });
    }),
  );

  /**
   * What it costs to cook one recipe at a store, in whole packages. A preview of the
   * planner's cost model for a single recipe.
   */
  app.get(
    '/recipes/:id/cost',
    route(async (req, res) => {
      const q = costQuery.parse(req.query);
      const recipe = await deps.recipes.get(String(req.params.id));
      if (!recipe) return res.status(404).json({ error: 'Recipe not found' });

      const productIds = recipe.ingredients.map((i) => i.productId);
      const priceResults = await deps.prices.getPrices(q.locationId, productIds);
      const resultFor = new Map(priceResults.map((r) => [r.productId, r]));

      // Cook with the substitute when the original is unavailable, so package sizes
      // and prices both come from the product actually being bought.
      const swapped = {
        ...recipe,
        ingredients: recipe.ingredients.map((i) => {
          const sub = resultFor.get(i.productId)?.substituteProductId;
          return sub ? { ...i, productId: sub } : i;
        }),
      };
      const products = await deps.products.byIds(swapped.ingredients.map((i) => i.productId));
      const priceMap = new Map<string, ProductPrice>();
      for (const r of priceResults)
        if (r.price) priceMap.set(r.substituteProductId ?? r.productId, r.price);

      const list = buildShoppingList(
        [{ recipe: swapped, servings: q.servings ?? recipe.servings }],
        new Map(products.map((p) => [p.id, p])),
        priceMap,
      );
      const originalOf = new Map(
        priceResults
          .filter((r) => r.substituteProductId)
          .map((r) => [r.substituteProductId!, r.productId]),
      );
      const fetchedTimes = priceResults.flatMap((r) => (r.price ? [r.price.fetchedAt] : []));
      res.json({
        recipeId: recipe.id,
        locationId: q.locationId,
        servings: q.servings ?? recipe.servings,
        totalCents: list.totalCents,
        lines: list.lines.map((line) => {
          const originalId = originalOf.get(line.productId) ?? line.productId;
          const pr = resultFor.get(originalId)!;
          return {
            ...line,
            status: pr.status,
            substitutesFor: pr.substituteProductId ? originalId : null,
            stale: pr.stale,
          };
        }),
        /** Ingredients with no price and no working substitute: the recipe should be flagged. */
        unavailableProductIds: priceResults
          .filter((r) => r.status === 'unavailable' || r.status === 'unmapped')
          .map((r) => r.productId),
        /** Oldest price used, so the app can say "prices as of ...". */
        pricesAsOf: fetchedTimes.sort()[0] ?? null,
      });
    }),
  );

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) {
      return res.status(400).json({
        error: 'Invalid request',
        issues: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      });
    }
    if (err instanceof KrogerApiError) {
      console.error(err);
      return res.status(502).json({ error: 'Kroger is unavailable right now. Try again shortly.' });
    }
    console.error(err);
    res.status(500).json({ error: 'Something went wrong' });
  });

  return app;
}
