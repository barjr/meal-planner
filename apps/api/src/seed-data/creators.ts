import type { CreatorCredit } from '@meal-planner/core';

/**
 * TikTok credits and the Trending collection, curated by hand. Nothing here is scraped
 * or fetched: each entry is a recipe we wrote in our own words after watching a
 * creator's public video, and the app credits the creator and plays that video in
 * TikTok's official embed player.
 *
 * To credit a recipe, add an entry with the recipe's id (from recipes.ts), the
 * creator's handle, and the link from TikTok's Share > Copy link on the video. The
 * link must be the full https://www.tiktok.com/@handle/video/<number> form, not a
 * vm.tiktok.com short link. Set `trending: true` to show it in the Trending
 * collection. See docs/adding-recipes.md.
 */
export interface CuratedCredit {
  recipeId: string;
  /** e.g. "@creatorname" */
  handle: string;
  /** e.g. "https://www.tiktok.com/@creatorname/video/7301234567890123456" */
  videoUrl: string;
  trending: boolean;
}

export const curatedCredits: CuratedCredit[] = [
  // {
  //   recipeId: 'black-bean-tacos',
  //   handle: '@creatorname',
  //   videoUrl: 'https://www.tiktok.com/@creatorname/video/7301234567890123456',
  //   trending: true,
  // },
];

export function creatorFor(c: CuratedCredit): CreatorCredit {
  const handle = c.handle.startsWith('@') ? c.handle : `@${c.handle}`;
  return {
    handle,
    profileUrl: `https://www.tiktok.com/${handle}`,
    videoUrl: c.videoUrl,
  };
}

/** Recipes with their curated credit and Trending flag applied. */
export function withCredits<
  R extends { id: string; creator: CreatorCredit | null; isTrending: boolean },
>(recipes: readonly R[], credits: readonly CuratedCredit[] = curatedCredits): R[] {
  const byId = new Map(credits.map((c) => [c.recipeId, c]));
  return recipes.map((r) => {
    const c = byId.get(r.id);
    return c ? { ...r, creator: creatorFor(c), isTrending: c.trending } : r;
  });
}
