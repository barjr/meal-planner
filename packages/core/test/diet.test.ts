import { recipeDietTags, suitsHousehold, isDietTag } from '../src/diet';
import type { Allergen } from '../src/types';

const products = new Map<string, { contains: Allergen[] }>([
  ['chicken', { contains: ['meat'] }],
  ['bacon', { contains: ['meat', 'pork'] }],
  ['cheddar', { contains: ['dairy'] }],
  ['eggs', { contains: ['egg'] }],
  ['bread', { contains: ['gluten'] }],
  ['peanut-butter', { contains: ['nuts'] }],
  ['shrimp', { contains: ['shellfish'] }],
  ['salmon', { contains: ['fish'] }],
  ['rice', { contains: [] }],
  ['beans', { contains: [] }],
]);

const recipe = (...ids: string[]) => ({
  ingredients: ids.map((productId) => ({ productId, quantity: 1, display: '1' })),
});

describe('recipeDietTags', () => {
  it('marks a plant-only recipe as fitting every diet', () => {
    expect(recipeDietTags(recipe('rice', 'beans'), products)).toEqual([
      'vegetarian',
      'vegan',
      'gluten-free',
      'dairy-free',
      'nut-free',
      'pork-free',
      'shellfish-free',
    ]);
  });

  it('treats egg and dairy as vegetarian but not vegan', () => {
    const tags = recipeDietTags(recipe('eggs', 'cheddar'), products);
    expect(tags).toContain('vegetarian');
    expect(tags).not.toContain('vegan');
    expect(tags).not.toContain('dairy-free');
  });

  it('treats fish and shellfish as not vegetarian', () => {
    expect(recipeDietTags(recipe('salmon'), products)).not.toContain('vegetarian');
    const shrimp = recipeDietTags(recipe('shrimp'), products);
    expect(shrimp).not.toContain('vegetarian');
    expect(shrimp).not.toContain('shellfish-free');
    expect(shrimp).toContain('pork-free');
  });

  it('flags pork separately from other meat', () => {
    expect(recipeDietTags(recipe('chicken'), products)).toContain('pork-free');
    expect(recipeDietTags(recipe('bacon'), products)).not.toContain('pork-free');
  });

  it('throws on an unknown product so bad seed data fails loudly', () => {
    expect(() => recipeDietTags(recipe('mystery'), products)).toThrow(/mystery/);
  });
});

describe('suitsHousehold', () => {
  it('accepts anything when nobody has restrictions', () => {
    expect(suitsHousehold(recipe('bacon', 'shrimp'), products, [])).toBe(true);
  });

  it('requires a shared meal to satisfy every member combined', () => {
    // One member is vegetarian, another is gluten-free.
    const restrictions = ['vegetarian', 'gluten-free'] as const;
    expect(suitsHousehold(recipe('rice', 'cheddar'), products, restrictions)).toBe(true);
    expect(suitsHousehold(recipe('bread', 'cheddar'), products, restrictions)).toBe(false);
    expect(suitsHousehold(recipe('chicken', 'rice'), products, restrictions)).toBe(false);
  });

  it('excludes nuts for a nut-free member', () => {
    expect(suitsHousehold(recipe('peanut-butter', 'bread'), products, ['nut-free'])).toBe(false);
  });
});

describe('isDietTag', () => {
  it('recognises valid tags only', () => {
    expect(isDietTag('vegan')).toBe(true);
    expect(isDietTag('keto')).toBe(false);
  });
});
