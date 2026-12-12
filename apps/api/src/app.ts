import {
  BODY_WEIGHT_LB,
  DIET_TAGS,
  GOALS,
  MEAL_TYPES,
  PlannerError,
  type DietTag,
} from '@meal-planner/core';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z, ZodError } from 'zod';
import {
  DiscoverNotConfiguredError,
  SpoonacularError,
  type DiscoverSource,
} from './discover/spoonacular';
import { cartRouter, type CartDeps } from './cart/routes';
import { KrogerApiError, type KrogerClient } from './kroger';
import { StorePlanner, type ProductsById } from './plans/storePlanner';
import type { PriceService } from './prices/priceService';
import { RECIPE_ORIGINS, type RecipeSource } from './recipes/recipeSource';
import {
  handleUserRecipeError,
  userRecipesRouter,
  type UserRecipeDeps,
} from './userRecipes/routes';

export interface AppDeps {
  kroger: KrogerClient;
  recipes: RecipeSource;
  prices: PriceService;
  products: ProductsById;
  krogerMode: 'mock' | 'live';
  /** Spoonacular recipe search for the Discover tab; optional. */
  discover?: DiscoverSource;
  /** Kroger sign-in and add-to-cart; optional. */
  cart?: Pick<CartDeps, 'customer' | 'sessions' | 'redirectUri'>;
  /** Adding recipes by hand or from a link; optional. */
  userRecipes?: Pick<UserRecipeDeps, 'store' | 'foods' | 'fetchPage'>;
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
  origin: z.enum(RECIPE_ORIGINS).optional(),
});

const locationId = z.string().min(1).max(32);

const discoverQuery = z.object({
  query: z.string().trim().min(2, 'query must be at least 2 characters').max(100),
  diets: csv(z.enum(DIET_TAGS)),
  offset: z.coerce.number().int().min(0).max(900).default(0),
});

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

const member = z.object({
  name: z.string().trim().min(1).max(40),
  dailyCalories: z.number().int().min(500).max(6000),
  restrictions: z.array(z.enum(DIET_TAGS)).max(DIET_TAGS.length).default([]),
  /** Optional goal; without one the member is planned for calories only. */
  goal: z
    .object({
      goal: z.enum(GOALS),
      bodyWeightLb: z.number().min(BODY_WEIGHT_LB.min).max(BODY_WEIGHT_LB.max).optional(),
      overrides: z
        .object({
          calories: z.number().int().min(500).max(6000).optional(),
          proteinG: z.number().min(0).max(1000).optional(),
          carbsG: z.number().min(0).max(1000).optional(),
          fatG: z.number().min(0).max(1000).optional(),
        })
        .strict()
        .nullish()
        .transform((v) => v ?? undefined),
    })
    .strict()
    // A client clearing a goal may send null; treat it as no goal.
    .nullish()
    .transform((v) => v ?? undefined),
});

const planBody = z.object({
  locationId,
  budgetCents: z.number().int().min(100).max(2_000_000),
  members: z.array(member).min(1).max(12),
  ownedStaples: z.array(z.string().min(1)).max(100).default([]),
  /** Products the household already has this week; they cost nothing. */
  onHand: z.array(z.string().min(1)).max(200).default([]),
  seed: z.number().int().nonnegative().optional(),
  /** Recipes from the week being replaced; "Plan a new week" leans away from them. */
  avoidRecipeIds: z.array(z.string().min(1).max(200)).max(100).default([]),
});

const selection = z.object({
  breakfast: z.array(z.string().min(1)).length(7),
  lunch: z.array(z.string().min(1).nullable()).length(7),
  dinner: z.array(z.string().min(1)).length(7),
  snack: z.array(z.string().min(1)).length(7),
});

// Scoring a week the user already has never leans away from anything.
const evaluateBody = planBody.omit({ avoidRecipeIds: true }).extend({ selection });
const swapBody = evaluateBody.extend({
  slot: z.object({ day: z.number().int().min(0).max(6), meal: z.enum(MEAL_TYPES) }),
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
  app.use(express.json({ limit: '50kb' }));
  // The phone app doesn't need CORS, but the Expo web preview runs on another origin.
  // The API serves no secrets or cookies, so any origin may read it.
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    if (req.method === 'OPTIONS') return void res.sendStatus(204);
    next();
  });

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
        origin: q.origin,
      });
      res.json({ recipes });
    }),
  );

  app.get(
    '/recipes/:id',
    route(async (req, res) => {
      const recipe = await deps.recipes.get(String(req.params.id));
      if (!recipe) return res.status(404).json({ error: 'Recipe not found' });
      const products = await deps.products.byIds(recipe.ingredients.map((i) => i.productId));
      const nameOf = new Map(products.map((p) => [p.id, p.name]));
      res.json({
        recipe: {
          ...recipe,
          ingredients: recipe.ingredients.map((i) => ({
            ...i,
            name: nameOf.get(i.productId) ?? i.productId,
          })),
        },
      });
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

  const planner = new StorePlanner({
    recipes: deps.recipes,
    prices: deps.prices,
    products: deps.products,
    kroger: deps.kroger,
    discover: deps.discover,
  });

  /** What it costs to cook one recipe at a store, in whole packages. */
  app.get(
    '/recipes/:id/cost',
    route(async (req, res) => {
      const q = costQuery.parse(req.query);
      const cost = await planner.recipeCost(q.locationId, String(req.params.id), q.servings);
      if (!cost) return res.status(404).json({ error: 'Recipe not found' });
      res.json(cost);
    }),
  );

  app.post(
    '/plans',
    route(async (req, res) => {
      res.json(await planner.plan(planBody.parse(req.body)));
    }),
  );

  app.post(
    '/plans/evaluate',
    route(async (req, res) => {
      const body = evaluateBody.parse(req.body);
      res.json(await planner.evaluate(body, body.selection));
    }),
  );

  app.post(
    '/plans/swap-options',
    route(async (req, res) => {
      const body = swapBody.parse(req.body);
      res.json(await planner.swapOptions(body, body.selection, body.slot));
    }),
  );

  // Spoonacular recipes are fetched live for every request and never stored: their
  // terms only allow keeping a recipe's id, title and image URL.
  const discover = () => {
    if (!deps.discover) throw new DiscoverNotConfiguredError();
    return deps.discover;
  };

  app.get(
    '/discover',
    route(async (req, res) => {
      const q = discoverQuery.parse(req.query);
      const { results, total } = await discover().search({
        query: q.query,
        diets: q.diets,
        offset: q.offset,
        number: 10,
      });
      res.json({ results, total, offset: q.offset });
    }),
  );

  app.get(
    '/discover/:id',
    route(async (req, res) => {
      const id = z.coerce.number().int().positive().parse(req.params.id);
      const recipe = await discover().get(id);
      if (!recipe) return void res.status(404).json({ error: 'Recipe not found' });
      res.json({ recipe });
    }),
  );
  if (deps.userRecipes) {
    app.use(
      userRecipesRouter({
        ...deps.userRecipes,
        recipes: deps.recipes,
        prices: deps.prices,
        products: deps.products,
        kroger: deps.kroger,
      }),
    );
  }
  if (deps.cart) {
    app.use(cartRouter({ ...deps.cart, products: deps.products, krogerMode: deps.krogerMode }));
  }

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
    if (err instanceof PlannerError) {
      return res.status(422).json({ error: err.message });
    }
    if (err instanceof SyntaxError && 'body' in (err as object)) {
      return res.status(400).json({ error: 'Request body must be valid JSON' });
    }
    if (handleUserRecipeError(err, res)) return;
    if (err instanceof DiscoverNotConfiguredError) {
      return res.status(503).json({ error: 'Recipe discovery is not set up yet.' });
    }
    if (err instanceof SpoonacularError) {
      console.error(err);
      if (err.status === 402) {
        return res
          .status(429)
          .json({ error: "Today's recipe search limit is used up. Try again tomorrow." });
      }
      return res
        .status(502)
        .json({ error: 'Recipe search is unavailable right now. Try again shortly.' });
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
