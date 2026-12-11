import type { DietTag } from '@meal-planner/core';

/**
 * Recipe discovery through the Spoonacular API.
 *
 * This is deliberately not a planner RecipeSource. Spoonacular's terms only allow us
 * to keep a recipe's id, title and image URL; everything else (ingredients, steps,
 * nutrition) may not be stored, and caching needs their written permission and lasts
 * at most an hour. The planner needs stored, Kroger-mapped ingredients, so it keeps
 * using our curated recipes, and Spoonacular recipes are fetched live for browsing.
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

export interface DiscoverSource {
  search(q: DiscoverQuery): Promise<{ results: DiscoverSummary[]; total: number }>;
  get(id: number): Promise<DiscoverRecipe | null>;
}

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
  extendedIngredients?: Array<{ original?: string }>;
  analyzedInstructions?: Array<{ steps?: Array<{ step?: string }> }>;
  nutrition?: { nutrients?: Array<{ name: string; amount: number }> };
}

type FetchFn = typeof fetch;

export class SpoonacularClient implements DiscoverSource {
  private readonly baseUrl: string;
  private readonly fetchFn: FetchFn;

  constructor(
    private readonly apiKey: string | undefined,
    opts: { baseUrl?: string; fetchFn?: FetchFn } = {},
  ) {
    this.baseUrl = (opts.baseUrl ?? 'https://api.spoonacular.com').replace(/\/$/, '');
    this.fetchFn = opts.fetchFn ?? fetch;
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
    try {
      const r = await this.request<SpoonacularInfo>(`/recipes/${id}/information`, {
        includeNutrition: 'true',
      });
      return toRecipe(r);
    } catch (err) {
      if (err instanceof SpoonacularError && err.status === 404) return null;
      throw err;
    }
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
