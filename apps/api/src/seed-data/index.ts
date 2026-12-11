import { seedRecipes as recipes } from './recipes';
import { servingSizes } from './servingSizes';

export { seedProducts, seedSubstitutes, type SeedProduct } from './products';
export { servingSizes } from './servingSizes';

/** The curated recipes, each with its plain-language serving size. */
export const seedRecipes = recipes.map((r) => ({ ...r, servingSize: servingSizes[r.id] }));
