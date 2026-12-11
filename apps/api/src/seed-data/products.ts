import type { Allergen, Product, StoreSection, Unit } from '@meal-planner/core';

/**
 * Every product the curated recipes use. Each recipe ingredient points at one of
 * these, so an ingredient is mapped to a Kroger product (and its package size) once.
 *
 * `krogerProductId` stays null until `pnpm kroger:map` has matched the product against
 * the live Kroger catalog. `mockPriceCents` is a realistic shelf price used only in
 * mock mode, so the app is fully usable before Kroger credentials exist.
 */
export interface SeedProduct extends Product {
  mockPriceCents: number;
}

type Def = [
  id: string,
  name: string,
  packageSize: number,
  unit: Unit,
  section: StoreSection,
  mockPriceCents: number,
  contains?: Allergen[],
  opts?: { staple?: boolean; searchTerm?: string },
];

const defs: Def[] = [
  // Produce
  ['spinach-baby', 'Baby spinach, 5 oz', 142, 'g', 'produce', 349],
  ['kale-chopped', 'Chopped kale, 5 oz', 142, 'g', 'produce', 269],
  ['romaine-hearts', 'Romaine hearts, 3 ct', 3, 'each', 'produce', 399],
  // Kroger sells loose produce by weight, so these are priced per pound and recipes
  // list them in grams (typical weights: cabbage head 900 g, Roma tomato 70 g,
  // sweet potato 200-300 g, zucchini 200 g, banana 120 g).
  ['cabbage-green', 'Green cabbage, per lb', 454, 'g', 'produce', 89],
  ['onion-yellow', 'Yellow onions, 3 lb bag (about 8)', 8, 'each', 'produce', 399],
  ['garlic', 'Garlic, 3 bulbs (about 30 cloves)', 30, 'each', 'produce', 199],
  ['carrots', 'Carrots, 2 lb bag', 907, 'g', 'produce', 199],
  ['celery', 'Celery, 1 bunch', 680, 'g', 'produce', 229],
  ['bell-pepper-red', 'Red bell pepper', 1, 'each', 'produce', 125],
  ['bell-pepper-green', 'Green bell pepper', 1, 'each', 'produce', 99],
  ['tomato-roma', 'Roma tomatoes, per lb', 454, 'g', 'produce', 129],
  ['potatoes-russet', 'Russet potatoes, 5 lb bag', 2268, 'g', 'produce', 449],
  ['sweet-potato', 'Sweet potatoes, per lb', 454, 'g', 'produce', 149],
  ['broccoli-crowns', 'Broccoli crowns, about 1 lb', 454, 'g', 'produce', 249],
  ['zucchini', 'Zucchini, per lb', 454, 'g', 'produce', 159],
  ['cucumber', 'Cucumber', 1, 'each', 'produce', 79],
  ['avocado', 'Hass avocado', 1, 'each', 'produce', 125],
  ['lemon', 'Lemon', 1, 'each', 'produce', 69],
  ['lime', 'Lime', 1, 'each', 'produce', 33],
  ['banana', 'Bananas, per lb', 454, 'g', 'produce', 55],
  ['apples-gala', 'Gala apples, 3 lb bag (about 9)', 9, 'each', 'produce', 499],
  ['cilantro', 'Cilantro, 1 bunch', 1, 'each', 'produce', 99],
  ['green-onions', 'Green onions, 1 bunch', 1, 'each', 'produce', 99],
  ['mushrooms-white', 'White mushrooms, 8 oz', 227, 'g', 'produce', 229],

  // Meat & seafood
  // Fresh chicken and salmon are sold by weight, so they are priced per pound.
  [
    'chicken-thighs',
    'Boneless skinless chicken thighs, per lb',
    454,
    'g',
    'meat-seafood',
    399,
    ['meat'],
  ],
  [
    'chicken-breast',
    'Boneless skinless chicken breast, per lb',
    454,
    'g',
    'meat-seafood',
    349,
    ['meat'],
  ],
  [
    'salmon-frozen',
    'Atlantic salmon fillet, per lb',
    454,
    'g',
    'meat-seafood',
    999,
    ['fish'],
    { searchTerm: 'Atlantic salmon fillet' },
  ],
  ['ground-turkey', 'Ground turkey 93% lean, 1 lb', 454, 'g', 'meat-seafood', 499, ['meat']],
  ['ground-beef', 'Ground beef 80% lean, 1 lb', 454, 'g', 'meat-seafood', 549, ['meat']],
  ['pork-sausage', 'Ground pork sausage, 1 lb', 454, 'g', 'meat-seafood', 399, ['meat', 'pork']],
  ['deli-turkey', 'Sliced deli turkey, 9 oz', 255, 'g', 'meat-seafood', 449, ['meat']],
  ['tuna-canned', 'Chunk light tuna in water, 5 oz can', 142, 'g', 'canned-goods', 109, ['fish']],

  // Frozen
  ['tilapia-frozen', 'Frozen tilapia fillets, 2 lb', 907, 'g', 'frozen', 999, ['fish']],
  ['shrimp-frozen', 'Frozen raw shrimp, peeled, 2 lb', 907, 'g', 'frozen', 1598, ['shellfish']],
  ['mixed-vegetables-frozen', 'Frozen mixed vegetables, 12 oz', 340, 'g', 'frozen', 129],
  ['peas-frozen', 'Frozen sweet peas, 12 oz', 340, 'g', 'frozen', 129],
  ['corn-frozen', 'Frozen sweet corn, 12 oz', 340, 'g', 'frozen', 129],
  [
    'berries-frozen',
    'Frozen blueberries, 16 oz',
    454,
    'g',
    'frozen',
    399,
    [],
    { searchTerm: 'Kroger frozen blueberries' },
  ],

  // Dairy & eggs
  ['eggs-large', 'Large eggs, 12 ct', 12, 'each', 'dairy-eggs', 299, ['egg']],
  ['milk-2pct', '2% milk, 1 gallon', 3785, 'ml', 'dairy-eggs', 329, ['dairy']],
  ['almond-milk', 'Unsweetened almond milk, half gallon', 1890, 'ml', 'dairy-eggs', 299, ['nuts']],
  ['greek-yogurt', 'Plain nonfat Greek yogurt, 32 oz', 907, 'g', 'dairy-eggs', 499, ['dairy']],
  ['cottage-cheese', 'Low-fat cottage cheese, 16 oz', 454, 'g', 'dairy-eggs', 279, ['dairy']],
  ['cheddar-shredded', 'Shredded sharp cheddar, 8 oz', 227, 'g', 'dairy-eggs', 249, ['dairy']],
  ['mozzarella-shredded', 'Shredded mozzarella, 8 oz', 227, 'g', 'dairy-eggs', 249, ['dairy']],
  ['parmesan-grated', 'Grated parmesan, 8 oz', 227, 'g', 'dairy-eggs', 399, ['dairy']],
  ['feta-crumbled', 'Crumbled feta, 4 oz', 113, 'g', 'dairy-eggs', 299, ['dairy']],
  ['butter', 'Salted butter, 1 lb', 454, 'g', 'dairy-eggs', 429, ['dairy']],
  ['hummus', 'Classic hummus, 10 oz', 283, 'g', 'dairy-eggs', 349],

  // Bakery
  [
    'bread-whole-wheat',
    'Whole wheat bread, 20 oz loaf (about 20 slices)',
    20,
    'each',
    'bakery',
    249,
    ['gluten'],
  ],
  ['english-muffins', 'Whole wheat English muffins, 6 ct', 6, 'each', 'bakery', 249, ['gluten']],
  ['tortillas-flour', 'Flour tortillas, 10 ct', 10, 'each', 'bakery', 249, ['gluten']],
  ['tortillas-corn', 'Corn tortillas, 30 ct', 30, 'each', 'bakery', 229],

  // Grains & pasta
  // Regular oats are commonly cross-contaminated, so we treat them as containing gluten.
  ['rolled-oats', 'Old-fashioned rolled oats, 18 oz', 510, 'g', 'grains-pasta', 279, ['gluten']],
  ['rice-white', 'Long grain white rice, 2 lb', 907, 'g', 'grains-pasta', 179],
  ['rice-brown', 'Brown rice, 2 lb', 907, 'g', 'grains-pasta', 229],
  ['quinoa', 'Quinoa, 16 oz', 454, 'g', 'grains-pasta', 359],
  ['spaghetti', 'Spaghetti, 1 lb', 454, 'g', 'grains-pasta', 129, ['gluten']],
  ['penne', 'Penne rigate, 1 lb', 454, 'g', 'grains-pasta', 129, ['gluten']],
  [
    'lentils-dry',
    'Dry lentils, 1 lb',
    454,
    'g',
    'grains-pasta',
    229,
    [],
    { searchTerm: 'Kroger lentil beans' },
  ],

  // Canned goods & pantry
  ['black-beans-can', 'Black beans, 15 oz can', 425, 'g', 'canned-goods', 89],
  ['kidney-beans-can', 'Red kidney beans, 15 oz can', 425, 'g', 'canned-goods', 89],
  ['chickpeas-can', 'Chickpeas, 15 oz can', 425, 'g', 'canned-goods', 89],
  ['diced-tomatoes-can', 'Diced tomatoes, 14.5 oz can', 411, 'g', 'canned-goods', 89],
  ['crushed-tomatoes-can', 'Crushed tomatoes, 28 oz can', 794, 'g', 'canned-goods', 179],
  ['tomato-paste', 'Tomato paste, 6 oz can', 170, 'g', 'canned-goods', 69],
  ['marinara', 'Marinara sauce, 24 oz jar', 680, 'g', 'canned-goods', 229],
  ['coconut-milk', 'Coconut milk, 13.5 oz can', 400, 'ml', 'canned-goods', 189],
  ['chicken-broth', 'Chicken broth, 32 oz carton', 946, 'ml', 'canned-goods', 199, ['meat']],
  ['vegetable-broth', 'Vegetable broth, 32 oz carton', 946, 'ml', 'canned-goods', 199],
  ['peanut-butter', 'Creamy peanut butter, 16 oz', 454, 'g', 'pantry', 229, ['nuts']],
  ['honey', 'Honey, 12 oz', 340, 'g', 'pantry', 399],
  ['salsa', 'Medium chunky salsa, 16 oz', 454, 'g', 'pantry', 249],

  // Pantry staples: bought once per plan, not per recipe.
  [
    'olive-oil',
    'Extra virgin olive oil, 16.9 oz',
    500,
    'ml',
    'spices-oils',
    599,
    [],
    { staple: true },
  ],
  ['salt', 'Iodized salt, 26 oz', 737, 'g', 'spices-oils', 99, [], { staple: true }],
  ['black-pepper', 'Ground black pepper, 3 oz', 85, 'g', 'spices-oils', 299, [], { staple: true }],
  ['garlic-powder', 'Garlic powder, 3 oz', 85, 'g', 'spices-oils', 329, [], { staple: true }],
  ['cumin', 'Ground cumin, 1.5 oz', 42, 'g', 'spices-oils', 249, [], { staple: true }],
  ['chili-powder', 'Chili powder, 2.5 oz', 71, 'g', 'spices-oils', 249, [], { staple: true }],
  ['paprika', 'Paprika, 2.5 oz', 71, 'g', 'spices-oils', 249, [], { staple: true }],
  [
    'italian-seasoning',
    'Italian seasoning, 0.9 oz',
    25,
    'g',
    'spices-oils',
    249,
    [],
    { staple: true },
  ],
  ['cinnamon', 'Ground cinnamon, 2.4 oz', 68, 'g', 'spices-oils', 249, [], { staple: true }],
  ['curry-powder', 'Curry powder, 1.75 oz', 50, 'g', 'spices-oils', 349, [], { staple: true }],
  ['baking-powder', 'Baking powder, 8.1 oz', 230, 'g', 'spices-oils', 249, [], { staple: true }],
  // Most soy sauce is brewed with wheat.
  ['soy-sauce', 'Soy sauce, 10 oz', 296, 'ml', 'spices-oils', 249, ['gluten'], { staple: true }],
];

export const seedProducts: SeedProduct[] = defs.map(
  ([id, name, packageSize, unit, section, mockPriceCents, contains = [], opts = {}]) => ({
    id,
    name,
    krogerProductId: null,
    searchTerm: opts.searchTerm ?? name.split(',')[0]!,
    packageSize,
    unit,
    section,
    isStaple: opts.staple ?? false,
    contains,
    mockPriceCents,
  }),
);

/**
 * Fallbacks when a product is missing or out of stock, best first. A substitute must
 * never add an allergen the original doesn't have (enforced by a seed test), so
 * swapping can't break a household's dietary restrictions.
 */
export const seedSubstitutes: Array<[productId: string, substituteIds: string[]]> = [
  ['spinach-baby', ['kale-chopped']],
  ['kale-chopped', ['spinach-baby']],
  ['chicken-breast', ['chicken-thighs']],
  ['chicken-thighs', ['chicken-breast']],
  ['ground-turkey', ['ground-beef']],
  ['ground-beef', ['ground-turkey']],
  ['rice-white', ['rice-brown']],
  ['rice-brown', ['rice-white']],
  ['spaghetti', ['penne']],
  ['penne', ['spaghetti']],
  ['cheddar-shredded', ['mozzarella-shredded']],
  ['mozzarella-shredded', ['cheddar-shredded']],
  ['black-beans-can', ['kidney-beans-can']],
  ['kidney-beans-can', ['black-beans-can']],
  ['diced-tomatoes-can', ['crushed-tomatoes-can']],
  ['crushed-tomatoes-can', ['diced-tomatoes-can']],
  ['tilapia-frozen', ['salmon-frozen']],
  ['salmon-frozen', ['tilapia-frozen']],
  ['bell-pepper-red', ['bell-pepper-green']],
  ['bell-pepper-green', ['bell-pepper-red']],
  ['lime', ['lemon']],
  ['lemon', ['lime']],
  ['mixed-vegetables-frozen', ['peas-frozen', 'corn-frozen']],
];
