/** Prints how many recipes each diet can choose from, per meal. `pnpm recipes:coverage` */
import { DIET_TAGS, MEAL_TYPES, recipeDietTags } from '@meal-planner/core';
import { seedProducts, seedRecipes } from '../src/seed-data';

const products = new Map(seedProducts.map((p) => [p.id, p]));
const count = (meal: string, tag?: string) =>
  seedRecipes.filter(
    (r) =>
      r.mealType === meal &&
      (!tag || recipeDietTags(r, products).includes(tag as (typeof DIET_TAGS)[number])),
  ).length;

console.info('| Diet | Breakfast | Lunch | Dinner | Snack |\n| --- | --- | --- | --- | --- |');
console.info(`| (none) | ${MEAL_TYPES.map((m) => count(m)).join(' | ')} |`);
for (const tag of DIET_TAGS)
  console.info(`| ${tag} | ${MEAL_TYPES.map((m) => count(m, tag)).join(' | ')} |`);
