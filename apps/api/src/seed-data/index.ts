import { withCredits } from './creators';
import { seedRecipes as recipes } from './recipes';
import { servingSizes } from './servingSizes';

export { seedProducts, seedSubstitutes, type SeedProduct } from './products';
export { servingSizes } from './servingSizes';
export { curatedCredits, withCredits, type CuratedCredit } from './creators';

/** The curated recipes, each with its plain-language serving size and any TikTok credit. */
export const seedRecipes = withCredits(recipes).map((r) => ({
  ...r,
  servingSize: servingSizes[r.id],
}));
