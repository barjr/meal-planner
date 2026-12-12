/**
 * The store planner through its own interface, with no database: seed recipes and
 * products in memory, the mock Kroger client and an in-memory price cache.
 */
import { PlannerError, type Selection } from '@meal-planner/core';
import type { DiscoverSource } from '../src/discover/spoonacular';
import { DiscoverNotConfiguredError } from '../src/discover/spoonacular';
import { MockKrogerClient } from '../src/kroger/mockClient';
import { StorePlanner, type WeekRequest } from '../src/plans/storePlanner';
import { InMemoryPriceCache } from '../src/prices/priceCache';
import { PriceService, type ProductLookup } from '../src/prices/priceService';
import { InMemoryRecipeSource } from '../src/recipes/inMemoryRecipeSource';
import { seedProducts, seedRecipes, seedSubstitutes } from '../src/seed-data';

const productById = new Map(seedProducts.map((p) => [p.id, p]));
const substitutes = new Map(seedSubstitutes);
const products: ProductLookup = {
  byIds: async (ids) => ids.flatMap((id) => productById.get(id) ?? []),
  substitutes: async (ids) =>
    new Map(ids.flatMap((id) => (substitutes.has(id) ? [[id, substitutes.get(id)!]] : []))),
};
const recipes = new InMemoryRecipeSource(seedRecipes, productById);

const BRUSCHETTA = 'spoonacular:dinner:715538';
const bruschetta = {
  id: 715538,
  title: 'Bruschetta pasta',
  servings: 4,
  nutrition: { calories: 650, proteinG: 20, carbsG: 90, fatG: 18 },
  readyInMinutes: 35,
  ingredients: [
    {
      name: 'penne',
      original: '1 lb penne',
      amount: 1,
      unit: 'lb',
      metric: { amount: 453.6, unit: 'g' },
      aisle: 'Pasta and Rice',
    },
    {
      name: 'roma tomatoes',
      original: '4 roma tomatoes',
      amount: 280,
      unit: 'g',
      metric: null,
      aisle: 'Produce',
    },
    {
      name: 'truffle',
      original: '1 black truffle',
      amount: 1,
      unit: '',
      metric: null,
      aisle: null,
    },
  ],
};

function setup(discover?: DiscoverSource) {
  const kroger = new MockKrogerClient(seedProducts);
  const planner = new StorePlanner({
    recipes,
    prices: new PriceService({
      kroger,
      cache: new InMemoryPriceCache(),
      products,
      ttlHours: 24,
      quoteKey: (p) => p.krogerProductId ?? p.id,
    }),
    products,
    kroger,
    discover,
  });
  return { planner, kroger };
}

function fakeDiscover(): DiscoverSource {
  return {
    search: jest.fn(),
    get: jest.fn(),
    getForPlanning: jest.fn(async (id: number) => (id === 715538 ? bruschetta : null)),
  } as unknown as DiscoverSource;
}

const household: WeekRequest = {
  locationId: 'MOCK-001',
  budgetCents: 15000,
  members: [
    { name: 'Sam', dailyCalories: 2200, restrictions: [] },
    { name: 'Alex', dailyCalories: 1800, restrictions: ['vegetarian'] },
  ],
  seed: 3,
};

type Line = { productId: string; lineTotalCents: number | null; isStaple: boolean };
const linesOf = (plan: { shoppingList: { sections: Array<{ lines: Line[] }> } }) =>
  plan.shoppingList.sections.flatMap((s) => s.lines);

const withDinner = (sel: Selection, day: number, id: string): Selection => ({
  ...sel,
  dinner: sel.dinner.map((d, i) => (i === day ? id : d)),
});

describe('StorePlanner', () => {
  describe('plan', () => {
    it('plans a week within budget with a list grouped by section', async () => {
      const { planner } = setup();
      const { plan, selection } = await planner.plan(household);
      expect(plan.meals).toHaveLength(28);
      expect(plan.withinBudget).toBe(true);
      expect(plan.costCents).toBeLessThanOrEqual(household.budgetCents);
      expect(plan.pricesAsOf).toEqual(expect.any(String));
      expect(plan.pricesStale).toBe(false);
      const sectionTotal = linesOf(plan).reduce((sum, l) => sum + (l.lineTotalCents ?? 0), 0);
      expect(sectionTotal).toBe(plan.costCents);
      expect(new Set(selection.dinner).size).toBe(7);
    });

    it('plans a mostly new week that avoids the last one, still within budget', async () => {
      // "Plan a new week" in the app sends a fresh seed and last week's recipes.
      const { planner } = setup();
      const last = await planner.plan({ ...household, seed: 1 });
      const lastIds = new Set(Object.values(last.selection).flat());
      const next = await planner.plan({
        ...household,
        seed: 2,
        avoidRecipeIds: [...lastIds] as string[],
      });
      expect(next.plan.withinBudget).toBe(true);
      const sharedDinners = next.selection.dinner.filter((d) => lastIds.has(d)).length;
      expect(sharedDinners).toBeLessThanOrEqual(3);
      // Without the hint, a new seed alone keeps most of the same dinners.
      const seedOnly = await planner.plan({ ...household, seed: 2 });
      expect(seedOnly.selection.dinner.filter((d) => lastIds.has(d)).length).toBeGreaterThan(
        sharedDinners,
      );
    });

    it('names each meal and says what a serving is', async () => {
      const { planner } = setup();
      const { plan } = await planner.plan(household);
      const snacksPerDay = plan.members.reduce((n, m) => n + m.snacksPerDay, 0);
      for (const m of plan.meals) {
        expect(m.name).toBe(seedRecipes.find((r) => r.id === m.recipeId)!.name);
        if (m.meal === 'snack') {
          expect(m.servings).toBe(snacksPerDay);
        } else {
          expect(m.servings).toBe(2);
          expect(m.servingSize).toEqual(expect.any(String));
          expect(m.calories).toBe(m.caloriesPerServing * 2);
        }
      }
    });

    it("respects every member's diet", async () => {
      const { planner } = setup();
      const { plan } = await planner.plan(household);
      const vegetarian = new Set(
        (await recipes.getAll({ diets: ['vegetarian'] })).map((r) => r.id),
      );
      for (const meal of plan.meals) expect(vegetarian.has(meal.recipeId)).toBe(true);
    });

    it('cooks with substitutes at a store with gaps', async () => {
      const { planner } = setup();
      const { plan } = await planner.plan({ ...household, locationId: 'MOCK-002' });
      const ids = linesOf(plan).map((l) => l.productId);
      expect(ids).not.toContain('kale-chopped');
      expect(ids).not.toContain('avocado');
    });

    it('reads prices from the cache when planning again', async () => {
      const { planner, kroger } = setup();
      await planner.plan(household);
      const quotes = () => kroger.calls.filter((c) => c.method === 'getQuotes').length;
      const before = quotes();
      await planner.plan(household);
      expect(quotes()).toBe(before);
    });
  });

  describe('evaluate and swap options', () => {
    it('prices a swapped week the same as the swap option promised', async () => {
      const { planner } = setup();
      const { selection } = await planner.plan(household);
      const { options } = await planner.swapOptions(household, selection, {
        day: 0,
        meal: 'dinner',
      });
      const alternative = options.find((o) => !o.isCurrent)!;
      const ev = await planner.evaluate(household, withDinner(selection, 0, alternative.recipeId));
      expect(ev.plan.budgetLeftCents).toBe(alternative.budgetLeftCents);
      expect(ev.notPriced).toEqual([]);
    });

    it('gives back the cost of items marked on hand', async () => {
      const { planner } = setup();
      const { plan, selection } = await planner.plan(household);
      const have = linesOf(plan).find((l) => !l.isStaple && (l.lineTotalCents ?? 0) > 0)!;
      const ev = await planner.evaluate({ ...household, onHand: [have.productId] }, selection);
      expect(ev.plan.costCents).toBe(plan.costCents - have.lineTotalCents!);
      expect(ev.plan.budgetLeftCents).toBe(plan.budgetLeftCents + have.lineTotalCents!);
      expect(ev.plan.shoppingList.totalCents).toBe(
        plan.shoppingList.totalCents - have.lineTotalCents!,
      );
    });

    it('flags over-budget swaps rather than hiding them', async () => {
      const { planner } = setup();
      const { plan, selection } = await planner.plan(household);
      const tight = { ...household, budgetCents: plan.costCents };
      const { options } = await planner.swapOptions(tight, selection, { day: 1, meal: 'dinner' });
      expect(options.length).toBeGreaterThan(1);
      expect(options.some((o) => o.overBudget)).toBe(true);
    });

    it('names recipes, not ids, in planner errors', async () => {
      const { planner } = setup();
      const { selection } = await planner.plan(household);
      // Alex is vegetarian.
      const edited = withDinner(selection, 0, 'turkey-chili');
      await expect(planner.evaluate(household, edited)).rejects.toThrow(
        new PlannerError(
          `"Turkey bean chili" doesn't fit this household's diets or isn't priced at this store.`,
        ),
      );
    });

    it('keeps an unknown id as it was in errors', async () => {
      const { planner } = setup();
      const { selection } = await planner.plan(household);
      await expect(
        planner.evaluate(household, withDinner(selection, 0, 'no-such-recipe')),
      ).rejects.toThrow('Unknown recipe "no-such-recipe".');
    });
  });

  describe('Discover recipes in the week', () => {
    it('prices a Discover recipe and lists what it could not price', async () => {
      const { planner } = setup(fakeDiscover());
      const { selection } = await planner.plan(household);
      const ev = await planner.evaluate(household, withDinner(selection, 2, BRUSCHETTA));
      expect(ev.plan.meals.find((m) => m.day === 2 && m.meal === 'dinner')).toMatchObject({
        recipeId: BRUSCHETTA,
        name: 'Bruschetta pasta',
        caloriesPerServing: 650,
      });
      const usedBy = ev.plan.shoppingList.sections
        .flatMap((s) => s.lines)
        .filter((l) => l.usedBy.includes(BRUSCHETTA))
        .map((l) => l.productId);
      expect(usedBy).toEqual(expect.arrayContaining(['penne', 'tomato-roma']));
      expect(ev.notPriced).toEqual([
        { recipeId: BRUSCHETTA, name: 'Bruschetta pasta', ingredients: ['truffle'] },
      ]);
    });

    it('offers it when swapping its slot and names it in errors', async () => {
      const { planner } = setup(fakeDiscover());
      const { selection } = await planner.plan(household);
      const edited = withDinner(selection, 2, BRUSCHETTA);
      const { options } = await planner.swapOptions(household, edited, { day: 2, meal: 'dinner' });
      expect(options.find((o) => o.isCurrent)!.name).toBe('Bruschetta pasta');

      const asLunch = { ...edited, lunch: edited.lunch.map((l, i) => (i === 3 ? BRUSCHETTA : l)) };
      await expect(planner.evaluate(household, asLunch)).rejects.toThrow('"Bruschetta pasta"');
    });

    it('asks for a swap when a Discover recipe has gone away', async () => {
      const { planner } = setup(fakeDiscover());
      const { selection } = await planner.plan(household);
      await expect(
        planner.evaluate(household, withDinner(selection, 2, 'spoonacular:dinner:1')),
      ).rejects.toThrow(PlannerError);
    });

    it('says Discover is not set up when a week uses it without a source', async () => {
      const { planner } = setup();
      const { selection } = await planner.plan(household);
      await expect(
        planner.evaluate(household, withDinner(selection, 2, BRUSCHETTA)),
      ).rejects.toThrow(DiscoverNotConfiguredError);
    });
  });

  describe('recipeCost', () => {
    it('costs a recipe in whole packages, staples counted once', async () => {
      const { planner } = setup();
      const cost = (await planner.recipeCost('MOCK-001', 'lentil-soup'))!;
      expect(cost.lines.find((l) => l.productId === 'vegetable-broth')).toMatchObject({
        packages: 2,
        lineTotalCents: 398,
      });
      expect(cost.lines.find((l) => l.productId === 'salt')).toMatchObject({
        packages: 1,
        isStaple: true,
      });
      expect(cost.totalCents).toBe(cost.lines.reduce((s, l) => s + (l.lineTotalCents ?? 0), 0));
      expect(cost.unavailableProductIds).toEqual([]);
      expect(cost.pricesAsOf).toEqual(expect.any(String));
    });

    it('scales to the requested servings', async () => {
      const { planner } = setup();
      const turkey = async (servings: number) =>
        (await planner.recipeCost('MOCK-001', 'turkey-chili', servings))!.lines.find(
          (l) => l.productId === 'ground-turkey',
        )!.packages;
      expect(await turkey(6)).toBe(2);
      expect(await turkey(12)).toBe(4);
    });

    it('cooks with a substitute and flags what cannot be bought', async () => {
      const { planner } = setup();
      const tacos = (await planner.recipeCost('MOCK-002', 'black-bean-tacos'))!;
      expect(tacos.unavailableProductIds).toEqual(['avocado']);

      const kale = (await planner.recipeCost('MOCK-002', 'kale-quinoa-salad'))!;
      const line = kale.lines.find((l) => l.productId === 'spinach-baby')!;
      expect(line).toMatchObject({ status: 'substituted', substitutesFor: 'kale-chopped' });
      expect(line.lineTotalCents).toBeGreaterThan(0);
    });

    it('returns null for an unknown recipe', async () => {
      const { planner } = setup();
      expect(await planner.recipeCost('MOCK-001', 'nope')).toBeNull();
    });
  });
});
