import type { DietTag, Nutrition } from '@meal-planner/core';

/**
 * Recipe discovery through the Spoonacular API.
 *
 * This is deliberately not a planner RecipeSource. Spoonacular's terms only allow us
 * to keep a recipe's id, title and image URL; everything else (ingredients, steps,
 * nutrition) may not be stored, and may be cached for at most an hour. So the planner
 * keeps using our curated recipes, and a Spoonacular recipe added to a week is kept
 * as its id only: its ingredients and nutrition are looked up again (through the
 * one-hour cache below) whenever that week is priced. See ./plannerRecipes.ts.
 *
 * Every result carries the original source's name and link, which the terms require
 * us to show, and the app shows a "Powered by spoonacular" backlink (free plan).
 */

export interface DiscoverSummary {
  id: number;
  title: string;
  image: string | null;
}

export interface DiscoverRecipe extends DiscoverSummary {
  servings: number;
  readyInMinutes: number | null;
  caloriesPerServing: number | null;
  /** Ingredient lines as the source wrote them, e.g. "1 cup rice". */
  ingredients: string[];
  steps: string[];
  sourceName: string | null;
  sourceUrl: string | null;
  diets: string[];
}

export interface DiscoverQuery {
  query: string;
  diets?: readonly DietTag[];
  number?: number;
  offset?: number;
}

/** One ingredient as Spoonacular measured it, for matching to a store product. */
export interface DiscoverIngredient {
  /** Plain ingredient name, e.g. "olive oil". */
  name: string;
  /** The line as the recipe wrote it, e.g. "2 tbsp extra-virgin olive oil". */
  original: string;
  amount: number;
  unit: string;
  /** The same amount in metric units, when Spoonacular could convert it. */
  metric: { amount: number; unit: string } | null;
  /** Spoonacular's grocery aisle, e.g. "Produce" or "Spices and Seasonings". */
  aisle: string | null;
}

/** What the planner needs from a Spoonacular recipe. Never stored; see above. */
export interface PlanningRecipe {
  id: number;
  title: string;
  servings: number;
  /** Per serving. */
  nutrition: Nutrition;
  readyInMinutes: number | null;
  ingredients: DiscoverIngredient[];
}

export interface DiscoverSource {
  search(q: DiscoverQuery): Promise<{ results: DiscoverSummary[]; total: number }>;
  get(id: number): Promise<DiscoverRecipe | null>;
  /** Ingredients and nutrition for pricing a week; null if the recipe is gone. */
  getForPlanning(id: number): Promise<PlanningRecipe | null>;
}

/** Spoonacular allows caching its data for at most one hour. */
export const SPOONACULAR_CACHE_MS = 60 * 60 * 1000;

export class SpoonacularError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'SpoonacularError';
  }
}

/** Thrown when no API key is configured, so the app can explain instead of failing. */
export class DiscoverNotConfiguredError extends Error {
  constructor() {
    super('Recipe discovery is not set up on this server.');
    this.name = 'DiscoverNotConfiguredError';
  }
}

/** Our diet tags as Spoonacular search filters. */
export function dietFilters(diets: readonly DietTag[]): Record<string, string> {
  const diet: string[] = [];
  const intolerances: string[] = [];
  const exclude: string[] = [];
  for (const d of diets) {
    if (d === 'vegetarian' || d === 'vegan') diet.push(d);
    else if (d === 'gluten-free') intolerances.push('gluten');
    else if (d === 'dairy-free') intolerances.push('dairy');
    else if (d === 'nut-free') intolerances.push('peanut', 'tree nut');
    else if (d === 'shellfish-free') intolerances.push('shellfish');
    else if (d === 'pork-free') exclude.push('pork', 'bacon', 'ham', 'sausage');
  }
  // Vegan implies vegetarian; Spoonacular treats a comma list as OR, so send one.
  const out: Record<string, string> = {};
  if (diet.length) out.diet = diet.includes('vegan') ? 'vegan' : 'vegetarian';
  if (intolerances.length) out.intolerances = intolerances.join(',');
  if (exclude.length) out.excludeIngredients = exclude.join(',');
  return out;
}

interface SpoonacularInfo {
  id: number;
  title: string;
  image?: string | null;
  servings?: number;
  readyInMinutes?: number;
  sourceName?: string | null;
  sourceUrl?: string | null;
  diets?: string[];
  extendedIngredients?: Array<{
    original?: string;
    name?: string;
    nameClean?: string | null;
    amount?: number;
    unit?: string;
    aisle?: string | null;
    measures?: { metric?: { amount?: number; unitShort?: string } };
  }>;
  analyzedInstructions?: Array<{ steps?: Array<{ step?: string }> }>;
  nutrition?: { nutrients?: Array<{ name: string; amount: number }> };
}

type FetchFn = typeof fetch;

export class SpoonacularClient implements DiscoverSource {
  private readonly baseUrl: string;
  private readonly fetchFn: FetchFn;
  private readonly now: () => number;
  /**
   * Recipe details by id, in memory only and for at most an hour (Spoonacular's limit).
   * Opening a recipe and then pricing a week with it costs one API call, not two, which
   * matters on the free plan's 50 points a day.
   */
  private readonly cache = new Map<number, { at: number; info: SpoonacularInfo | null }>();
  private static readonly MAX_CACHED = 500;

  constructor(
    private readonly apiKey: string | undefined,
    opts: { baseUrl?: string; fetchFn?: FetchFn; now?: () => number } = {},
  ) {
    this.baseUrl = (opts.baseUrl ?? 'https://api.spoonacular.com').replace(/\/$/, '');
    this.fetchFn = opts.fetchFn ?? fetch;
    this.now = opts.now ?? Date.now;
  }

  async search(q: DiscoverQuery): Promise<{ results: DiscoverSummary[]; total: number }> {
    const body = await this.request<{
      results: Array<{ id: number; title: string; image?: string }>;
      totalResults: number;
    }>('/recipes/complexSearch', {
      query: q.query,
      number: String(q.number ?? 10),
      offset: String(q.offset ?? 0),
      ...dietFilters(q.diets ?? []),
    });
    return {
      results: body.results.map((r) => ({ id: r.id, title: r.title, image: r.image ?? null })),
      total: body.totalResults,
    };
  }

  async get(id: number): Promise<DiscoverRecipe | null> {
    const info = await this.information(id);
    return info && toRecipe(info);
  }

  async getForPlanning(id: number): Promise<PlanningRecipe | null> {
    const info = await this.information(id);
    return info && toPlanningRecipe(info);
  }

  private async information(id: number): Promise<SpoonacularInfo | null> {
    const hit = this.cache.get(id);
    if (hit && this.now() - hit.at < SPOONACULAR_CACHE_MS) return hit.info;
    let info: SpoonacularInfo | null;
    try {
      info = await this.request<SpoonacularInfo>(`/recipes/${id}/information`, {
        includeNutrition: 'true',
      });
    } catch (err) {
      if (!(err instanceof SpoonacularError && err.status === 404)) throw err;
      info = null;
    }
    this.cache.delete(id);
    this.cache.set(id, { at: this.now(), info });
    // Drop expired entries, and the oldest ones past the size cap (Maps keep insertion order).
    for (const [key, entry] of this.cache) {
      const expired = this.now() - entry.at >= SPOONACULAR_CACHE_MS;
      if (!expired && this.cache.size <= SpoonacularClient.MAX_CACHED) break;
      this.cache.delete(key);
    }
    return info;
  }

  private async request<T>(path: string, params: Record<string, string>): Promise<T> {
    if (!this.apiKey) throw new DiscoverNotConfiguredError();
    const url = `${this.baseUrl}${path}?${new URLSearchParams(params).toString()}`;
    // The key goes in a header, never the URL, so it can't end up in logs.
    const res = await this.fetchFn(url, {
      headers: { Accept: 'application/json', 'x-api-key': this.apiKey },
    });
    if (!res.ok) {
      throw new SpoonacularError(`Spoonacular ${path} failed with HTTP ${res.status}`, res.status);
    }
    return (await res.json()) as T;
  }
}

export function toRecipe(r: SpoonacularInfo): DiscoverRecipe {
  const calories = r.nutrition?.nutrients?.find((n) => n.name === 'Calories')?.amount;
  return {
    id: r.id,
    title: r.title,
    image: r.image ?? null,
    servings: r.servings ?? 1,
    readyInMinutes: r.readyInMinutes ?? null,
    caloriesPerServing: calories === undefined ? null : Math.round(calories),
    ingredients: (r.extendedIngredients ?? []).map((i) => i.original ?? '').filter(Boolean),
    steps: (r.analyzedInstructions ?? [])
      .flatMap((block) => block.steps ?? [])
      .map((s) => s.step?.trim() ?? '')
      .filter(Boolean),
    sourceName: r.sourceName ?? null,
    sourceUrl: r.sourceUrl ?? null,
    diets: r.diets ?? [],
  };
}

export function toPlanningRecipe(r: SpoonacularInfo): PlanningRecipe {
  const nutrient = (name: string) =>
    r.nutrition?.nutrients?.find((n) => n.name === name)?.amount ?? 0;
  return {
    id: r.id,
    title: r.title,
    servings: r.servings && r.servings > 0 ? r.servings : 1,
    nutrition: {
      calories: Math.round(nutrient('Calories')),
      proteinG: Math.round(nutrient('Protein')),
      carbsG: Math.round(nutrient('Carbohydrates')),
      fatG: Math.round(nutrient('Fat')),
    },
    readyInMinutes: r.readyInMinutes ?? null,
    ingredients: (r.extendedIngredients ?? []).flatMap((i) => {
      const name = (i.nameClean || i.name || '').trim().toLowerCase();
      if (!name) return [];
      const m = i.measures?.metric;
      return [
        {
          name,
          original: i.original ?? name,
          amount: i.amount ?? 0,
          unit: i.unit ?? '',
          metric:
            m && typeof m.amount === 'number'
              ? { amount: m.amount, unit: m.unitShort ?? '' }
              : null,
          aisle: i.aisle ?? null,
        },
      ];
    }),
  };
}
