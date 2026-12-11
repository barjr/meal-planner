import type { HouseholdMember } from '../src/planner';
import type { Allergen, MealType, Product, Recipe, StoreSection, Unit } from '../src/types';

function product(
  id: string,
  packageSize: number,
  unit: Unit,
  section: StoreSection,
  contains: Allergen[] = [],
  isStaple = false,
): Product {
  return {
    id,
    name: id,
    krogerProductId: null,
    searchTerm: id,
    packageSize,
    unit,
    section,
    isStaple,
    contains,
  };
}

export const products = new Map<string, Product>(
  [
    product('rice', 1000, 'g', 'grains-pasta'),
    product('pasta', 450, 'g', 'grains-pasta', ['gluten']),
    product('oats', 1000, 'g', 'grains-pasta', ['gluten']),
    product('beans', 400, 'g', 'canned-goods'),
    product('tomatoes', 400, 'g', 'canned-goods'),
    product('chicken', 1000, 'g', 'meat-seafood', ['meat']),
    product('spinach', 150, 'g', 'produce'),
    product('onion', 6, 'each', 'produce'),
    product('peppers', 3, 'each', 'produce'),
    product('eggs', 12, 'each', 'dairy-eggs', ['egg']),
    product('cheese', 200, 'g', 'dairy-eggs', ['dairy']),
    product('bread', 20, 'each', 'bakery', ['gluten']),
    product('salt', 700, 'g', 'spices-oils', [], true),
    product('oil', 500, 'ml', 'spices-oils', [], true),
    product('saffron', 1, 'g', 'spices-oils', [], true),
  ].map((p) => [p.id, p]),
);

export const prices = new Map<string, number>([
  ['rice', 200],
  ['pasta', 150],
  ['oats', 400],
  ['beans', 100],
  ['tomatoes', 100],
  ['chicken', 900],
  ['spinach', 300],
  ['onion', 300],
  ['peppers', 350],
  ['eggs', 300],
  ['cheese', 300],
  ['bread', 250],
  ['salt', 100],
  ['oil', 500],
  ['saffron', 1500],
]);

let n = 0;
function recipe(
  mealType: MealType,
  calories: number,
  ingredients: Array<[string, number]>,
  id = `${mealType}-${++n}`,
): Recipe {
  return {
    id,
    name: id,
    mealType,
    servings: 4,
    nutrition: { calories, proteinG: 0, carbsG: 0, fatG: 0 },
    prepMinutes: 10,
    steps: [],
    ingredients: ingredients.map(([productId, quantity]) => ({ productId, quantity, display: '' })),
    creator: null,
    isTrending: false,
  };
}

export const recipes: Recipe[] = [
  recipe(
    'breakfast',
    400,
    [
      ['oats', 320],
      ['salt', 2],
    ],
    'oatmeal',
  ),
  recipe(
    'breakfast',
    350,
    [
      ['eggs', 8],
      ['spinach', 60],
      ['oil', 10],
    ],
    'eggs-spinach',
  ),
  recipe(
    'breakfast',
    380,
    [
      ['bread', 8],
      ['eggs', 4],
    ],
    'egg-toast',
  ),
  recipe(
    'breakfast',
    300,
    [
      ['bread', 8],
      ['cheese', 80],
    ],
    'cheese-toast',
  ),

  recipe(
    'lunch',
    450,
    [
      ['rice', 300],
      ['beans', 400],
      ['peppers', 1],
    ],
    'rice-beans',
  ),
  recipe(
    'lunch',
    420,
    [
      ['bread', 8],
      ['cheese', 100],
      ['tomatoes', 200],
    ],
    'grilled-cheese',
  ),
  recipe(
    'lunch',
    480,
    [
      ['pasta', 300],
      ['tomatoes', 400],
      ['spinach', 50],
    ],
    'pasta-salad',
  ),
  recipe(
    'lunch',
    400,
    [
      ['beans', 800],
      ['onion', 1],
      ['tomatoes', 400],
    ],
    'bean-soup',
  ),
  recipe(
    'lunch',
    500,
    [
      ['chicken', 300],
      ['rice', 200],
      ['peppers', 1],
    ],
    'chicken-rice-lunch',
  ),

  recipe(
    'dinner',
    600,
    [
      ['chicken', 500],
      ['rice', 300],
      ['peppers', 2],
      ['oil', 20],
    ],
    'chicken-peppers',
  ),
  recipe(
    'dinner',
    550,
    [
      ['chicken', 500],
      ['pasta', 450],
      ['tomatoes', 400],
    ],
    'chicken-pasta',
  ),
  recipe(
    'dinner',
    520,
    [
      ['chicken', 400],
      ['spinach', 100],
      ['rice', 300],
      ['salt', 3],
    ],
    'chicken-spinach',
  ),
  recipe(
    'dinner',
    500,
    [
      ['pasta', 450],
      ['tomatoes', 400],
      ['cheese', 100],
    ],
    'pasta-pomodoro',
  ),
  recipe(
    'dinner',
    480,
    [
      ['beans', 800],
      ['rice', 300],
      ['onion', 1],
      ['salt', 3],
    ],
    'beans-rice',
  ),
  recipe(
    'dinner',
    450,
    [
      ['eggs', 8],
      ['spinach', 100],
      ['cheese', 100],
    ],
    'frittata',
  ),
  recipe(
    'dinner',
    500,
    [
      ['rice', 300],
      ['eggs', 4],
      ['peppers', 2],
      ['onion', 1],
      ['oil', 20],
    ],
    'fried-rice',
  ),
  recipe(
    'dinner',
    470,
    [
      ['beans', 400],
      ['tomatoes', 400],
      ['onion', 2],
      ['peppers', 1],
    ],
    'chili',
  ),
  recipe(
    'dinner',
    560,
    [
      ['pasta', 450],
      ['spinach', 150],
      ['cheese', 100],
      ['oil', 20],
    ],
    'spinach-pasta',
  ),
  recipe(
    'dinner',
    520,
    [
      ['rice', 400],
      ['saffron', 1],
      ['onion', 1],
    ],
    'saffron-rice',
  ),
  recipe(
    'snack',
    200,
    [
      ['bread', 4],
      ['cheese', 60],
    ],
    'cheese-crackers',
  ),
  recipe('snack', 150, [['eggs', 8]], 'boiled-eggs'),
  recipe(
    'snack',
    180,
    [
      ['beans', 400],
      ['oil', 10],
    ],
    'roasted-beans',
  ),
];

export const couple: HouseholdMember[] = [
  { name: 'Sam', dailyCalories: 2000, restrictions: [] },
  { name: 'Alex', dailyCalories: 2000, restrictions: [] },
];

export const family: HouseholdMember[] = [
  { name: 'Sam', dailyCalories: 2200, restrictions: [] },
  { name: 'Alex', dailyCalories: 1800, restrictions: ['vegetarian'] },
  { name: 'Kid', dailyCalories: 1400, restrictions: [] },
];

export const baseInput = { recipes, products, prices };
