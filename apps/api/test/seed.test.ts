import { DIET_TAGS, MEAL_TYPES, recipeDietTags, type Product } from '@meal-planner/core';
import { seedProducts, seedSubstitutes } from '../src/seed-data/products';
import { curatedCredits, seedRecipes, servingSizes, withCredits } from '../src/seed-data';

const products = new Map<string, Product>(seedProducts.map((p) => [p.id, p]));

describe('seed products', () => {
  it('has unique ids', () => {
    expect(new Set(seedProducts.map((p) => p.id)).size).toBe(seedProducts.length);
  });

  it('has positive sizes and prices', () => {
    for (const p of seedProducts) {
      expect(p.packageSize).toBeGreaterThan(0);
      expect(p.mockPriceCents).toBeGreaterThan(0);
    }
  });

  it('is all used by at least one recipe (no dead products)', () => {
    const used = new Set(seedRecipes.flatMap((r) => r.ingredients.map((i) => i.productId)));
    const unused = seedProducts.filter((p) => !used.has(p.id)).map((p) => p.id);
    expect(unused).toEqual([]);
  });

  it('only has substitutes that exist and add no allergens', () => {
    for (const [id, subs] of seedSubstitutes) {
      const original = products.get(id);
      expect(original).toBeDefined();
      for (const subId of subs) {
        const sub = products.get(subId);
        expect(sub).toBeDefined();
        const added = sub!.contains.filter((a) => !original!.contains.includes(a));
        expect({ id, subId, added }).toEqual({ id, subId, added: [] });
      }
    }
  });
});

describe('seed recipes', () => {
  it('has unique ids', () => {
    expect(new Set(seedRecipes.map((r) => r.id)).size).toBe(seedRecipes.length);
  });

  it('says what one serving of every recipe looks like', () => {
    for (const r of seedRecipes)
      expect({ id: r.id, size: r.servingSize }).toEqual({
        id: r.id,
        size: expect.stringMatching(/\S/),
      });
    expect(Object.keys(servingSizes).sort()).toEqual(seedRecipes.map((r) => r.id).sort());
  });

  it('covers every meal type with enough variety for a week', () => {
    const count = (t: string) => seedRecipes.filter((r) => r.mealType === t).length;
    expect(count('breakfast')).toBeGreaterThanOrEqual(15);
    expect(count('lunch')).toBeGreaterThanOrEqual(20);
    // Seven distinct dinners are required; 25 leaves room for diets and swaps.
    expect(count('dinner')).toBeGreaterThanOrEqual(25);
    expect(count('snack')).toBeGreaterThanOrEqual(8);
  });

  it.each(seedRecipes.map((r) => [r.id, r] as const))(
    '%s references known products',
    (_id, recipe) => {
      for (const ing of recipe.ingredients) {
        expect(products.has(ing.productId)).toBe(true);
        expect(ing.quantity).toBeGreaterThan(0);
      }
      expect(new Set(recipe.ingredients.map((i) => i.productId)).size).toBe(
        recipe.ingredients.length,
      );
    },
  );

  it.each(seedRecipes.map((r) => [r.id, r] as const))(
    '%s has calories consistent with its macros',
    (_id, { nutrition: n }) => {
      // 4 kcal/g protein and carbs, 9 kcal/g fat. Fibre and rounding explain small gaps.
      const fromMacros = 4 * n.proteinG + 4 * n.carbsG + 9 * n.fatG;
      expect(Math.abs(fromMacros - n.calories) / n.calories).toBeLessThan(0.1);
    },
  );

  it('has a complete credit on every creator recipe', () => {
    for (const r of seedRecipes.filter((x) => x.creator)) {
      expect(r.creator!.handle).toMatch(/^@?[\w.]+$/);
      expect(r.creator!.profileUrl).toMatch(/^https:\/\/www\.tiktok\.com\/@/);
      expect(r.creator!.videoUrl).toMatch(/^https:\/\/www\.tiktok\.com\/@[\w.]+\/video\/\d+/);
    }
  });

  it('credits only known recipes, once each, with full TikTok video links', () => {
    const ids = new Set(seedRecipes.map((r) => r.id));
    const seen = new Set<string>();
    for (const c of curatedCredits) {
      expect(ids.has(c.recipeId)).toBe(true);
      expect(seen.has(c.recipeId)).toBe(false);
      seen.add(c.recipeId);
      expect(c.videoUrl).toMatch(/^https:\/\/www\.tiktok\.com\/@[\w.]+\/video\/\d{8,25}$/);
      expect(c.videoUrl.toLowerCase()).toContain(`/${c.handle.replace(/^@?/, '@').toLowerCase()}/`);
    }
  });

  it('applies a curated credit and the Trending flag to its recipe', () => {
    const [first] = seedRecipes;
    const [credited] = withCredits(
      [first!],
      [
        {
          recipeId: first!.id,
          handle: 'cook.it',
          videoUrl: 'https://www.tiktok.com/@cook.it/video/7301234567890123456',
          trending: true,
        },
      ],
    );
    expect(credited).toMatchObject({
      isTrending: true,
      creator: {
        handle: '@cook.it',
        profileUrl: 'https://www.tiktok.com/@cook.it',
        videoUrl: 'https://www.tiktok.com/@cook.it/video/7301234567890123456',
      },
    });
    expect(withCredits([first!], [])[0]).toBe(first);
  });

  it('offers at least two options per meal type for every single diet', () => {
    const gaps: string[] = [];
    for (const tag of DIET_TAGS) {
      for (const meal of MEAL_TYPES) {
        const n = seedRecipes.filter(
          (r) => r.mealType === meal && recipeDietTags(r, products).includes(tag),
        ).length;
        if (n < 2) gaps.push(`${tag}/${meal}: ${n}`);
      }
    }
    expect(gaps).toEqual([]);
  });
});
