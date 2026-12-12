import type { Nutrition } from '@meal-planner/core';
import { estimateGrams, type ParsedIngredient } from './ingredientLine';

/**
 * Calorie and macro estimates for a recipe from its ingredient list, using USDA
 * FoodData Central (free, public domain). Each ingredient is looked up by name among
 * USDA's reference foods (Foundation and SR Legacy, which give nutrients per 100 g),
 * then scaled by the ingredient's rough weight. It's an estimate: good enough to plan
 * a week's calories, and the user can always correct it.
 */

/** Nutrients in 100 g of a food. */
export type Per100g = Nutrition;

export interface FoodLookup {
  /** Nutrients per 100 g of the best match for a name, or null if nothing fits. */
  per100g(name: string): Promise<Per100g | null>;
}

export interface NutritionEstimate {
  /** Per serving, rounded like the curated recipes. */
  perServing: Nutrition;
  /** Lines that couldn't be counted (no amount, or no USDA match). */
  notCounted: string[];
}

export class NutritionUnavailableError extends Error {
  constructor(message = 'Nutrition lookup is unavailable right now.') {
    super(message);
    this.name = 'NutritionUnavailableError';
  }
}

const ENERGY_KCAL = [1008, 2047, 2048];
const PROTEIN = 1003;
const FAT = 1004;
const CARBS = 1005;

interface FdcFood {
  description?: string;
  foodNutrients?: Array<{ nutrientId?: number; value?: number; unitName?: string }>;
}

function nutrientsOf(food: FdcFood): Per100g | null {
  const byId = new Map<number, number>();
  for (const n of food.foodNutrients ?? []) {
    if (typeof n.nutrientId === 'number' && typeof n.value === 'number') {
      // Energy also comes in kJ under 1062; only kcal ids are read.
      if (n.unitName && n.unitName.toUpperCase() === 'KJ') continue;
      byId.set(n.nutrientId, n.value);
    }
  }
  const calories = ENERGY_KCAL.map((id) => byId.get(id)).find((v) => v !== undefined);
  if (calories === undefined) return null;
  return {
    calories,
    proteinG: byId.get(PROTEIN) ?? 0,
    carbsG: byId.get(CARBS) ?? 0,
    fatG: byId.get(FAT) ?? 0,
  };
}

/** USDA FoodData Central search. The key stays on the server. */
export class UsdaFoodLookup implements FoodLookup {
  private readonly cache = new Map<string, { at: number; value: Per100g | null }>();
  private static readonly TTL_MS = 7 * 24 * 60 * 60 * 1000;

  constructor(
    private readonly apiKey: string,
    private readonly fetchFn: typeof fetch = fetch,
    private readonly baseUrl = 'https://api.nal.usda.gov/fdc/v1',
    private readonly now: () => number = Date.now,
  ) {}

  async per100g(name: string): Promise<Per100g | null> {
    const key = name.trim().toLowerCase();
    if (!key) return null;
    const hit = this.cache.get(key);
    if (hit && this.now() - hit.at < UsdaFoodLookup.TTL_MS) return hit.value;

    let res: Response;
    try {
      res = await this.fetchFn(
        `${this.baseUrl}/foods/search?api_key=${encodeURIComponent(this.apiKey)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            query: key,
            dataType: ['Foundation', 'SR Legacy'],
            pageSize: 5,
          }),
          signal: AbortSignal.timeout(8000),
        },
      );
    } catch {
      throw new NutritionUnavailableError();
    }
    if (!res.ok) {
      throw new NutritionUnavailableError(
        res.status === 429 ? 'The nutrition lookup limit is used up for now.' : undefined,
      );
    }
    const body = (await res.json()) as { foods?: FdcFood[] };
    const value = (body.foods ?? []).map(nutrientsOf).find((n) => n !== null) ?? null;
    this.cache.set(key, { at: this.now(), value });
    return value;
  }
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Adds up every ingredient's nutrients and divides by servings. */
export async function estimateNutrition(
  ingredients: readonly ParsedIngredient[],
  servings: number,
  foods: FoodLookup,
): Promise<NutritionEstimate> {
  const total = { calories: 0, proteinG: 0, carbsG: 0, fatG: 0 };
  const notCounted: string[] = [];
  const looked = await Promise.all(
    ingredients.map(async (ing) => {
      const grams = estimateGrams(ing);
      if (grams === null) return { ing, grams, per: null };
      return { ing, grams, per: await foods.per100g(ing.name) };
    }),
  );
  for (const { ing, grams, per } of looked) {
    if (grams === null) {
      // Salt "to taste" adds nothing; say so only for things that would add calories.
      if (!/\b(salt|pepper|water|ice|spray)\b/.test(ing.name)) notCounted.push(ing.original);
      continue;
    }
    if (!per) {
      notCounted.push(ing.original);
      continue;
    }
    const f = grams / 100;
    total.calories += per.calories * f;
    total.proteinG += per.proteinG * f;
    total.carbsG += per.carbsG * f;
    total.fatG += per.fatG * f;
  }
  const s = Math.max(1, servings);
  return {
    perServing: {
      calories: Math.round(total.calories / s),
      proteinG: round1(total.proteinG / s),
      carbsG: round1(total.carbsG / s),
      fatG: round1(total.fatG / s),
    },
    notCounted,
  };
}
