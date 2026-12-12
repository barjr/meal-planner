/**
 * "Import from link": reads the schema.org Recipe data most recipe sites publish for
 * search engines (JSON-LD), from ONE page the user pasted.
 *
 * Only facts are kept: the title, the ingredient list, servings and total time, plus
 * where it came from. Instruction text, descriptions and photos are the site's own
 * writing and images, so they are never read into the result; the app links back to
 * the original page for the steps. There is no crawling or bulk import.
 */

export interface ImportedRecipe {
  name: string;
  /** Null when the page doesn't say. */
  servings: number | null;
  ingredients: string[];
  /** Total time in minutes, when the page says. */
  totalMinutes: number | null;
  sourceUrl: string;
  siteName: string;
}

export class RecipeImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RecipeImportError';
  }
}

const MAX_INGREDIENTS = 60;
const MAX_LINE = 200;

type Json = unknown;

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
  deg: '°',
  ndash: '–',
  mdash: '—',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
};

/** Plain text: entities decoded, tags dropped, whitespace collapsed. */
export function plainText(s: string): string {
  return s
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (whole, code: string) => {
      if (code[0] === '#') {
        const n =
          code[1]?.toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
        return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : whole;
      }
      return ENTITIES[code.toLowerCase()] ?? whole;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function isRecipe(node: Json): node is Record<string, Json> {
  if (!node || typeof node !== 'object' || Array.isArray(node)) return false;
  const type = (node as Record<string, Json>)['@type'];
  const types = Array.isArray(type) ? type : [type];
  return types.some((t) => typeof t === 'string' && t.toLowerCase() === 'recipe');
}

/** Depth-first search through arrays, @graph and nested objects for a Recipe node. */
function findRecipe(node: Json, depth = 0): Record<string, Json> | null {
  if (depth > 8 || !node || typeof node !== 'object') return null;
  if (isRecipe(node)) return node;
  const children = Array.isArray(node) ? node : Object.values(node as Record<string, Json>);
  for (const child of children) {
    const found = findRecipe(child, depth + 1);
    if (found) return found;
  }
  return null;
}

/** "4", "4 servings", "Serves 4-6", ["4", "4 servings"] -> 4. */
export function parseYield(y: Json): number | null {
  const values = Array.isArray(y) ? y : [y];
  for (const v of values) {
    if (typeof v === 'number' && v > 0) return Math.min(Math.round(v), 40);
    if (typeof v === 'string') {
      const m = /(\d+)/.exec(v);
      if (m && Number(m[1]) > 0) return Math.min(Number(m[1]), 40);
    }
  }
  return null;
}

/** ISO 8601 duration ("PT1H15M", "P0DT0H45M") in minutes. */
export function parseDuration(d: Json): number | null {
  if (typeof d !== 'string') return null;
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i.exec(d.trim());
  if (!m || d.trim() === 'P' || d.trim().toUpperCase() === 'PT') return null;
  const minutes =
    Number(m[1] ?? 0) * 1440 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) + Number(m[4] ?? 0) / 60;
  return Math.round(minutes);
}

function siteNameFrom(html: string, recipe: Record<string, Json>, url: URL): string {
  const og =
    /<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i.exec(html) ??
    /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:site_name["']/i.exec(html);
  if (og?.[1]) return plainText(og[1]).slice(0, 80);
  const publisher = recipe.publisher as Record<string, Json> | undefined;
  if (publisher && typeof publisher === 'object' && typeof publisher.name === 'string')
    return plainText(publisher.name).slice(0, 80);
  return url.hostname.replace(/^www\./, '');
}

/** Every JSON-LD block on the page, parsed; blocks that aren't valid JSON are skipped. */
function jsonLdBlocks(html: string): Json[] {
  const blocks: Json[] = [];
  const re = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    const raw = m[1]!.trim().replace(/^<!\[CDATA\[|\]\]>$/g, '');
    try {
      blocks.push(JSON.parse(raw));
    } catch {
      // Some sites emit broken JSON-LD; another block may still have the recipe.
    }
  }
  return blocks;
}

/** Pulls the recipe's facts out of a page. Throws RecipeImportError if there's no recipe data. */
export function extractRecipe(html: string, pageUrl: string): ImportedRecipe {
  const url = new URL(pageUrl);
  let recipe: Record<string, Json> | null = null;
  for (const block of jsonLdBlocks(html)) {
    recipe = findRecipe(block);
    if (recipe) break;
  }
  if (!recipe) {
    throw new RecipeImportError(
      "That page doesn't publish recipe data we can read. Try adding the recipe by hand.",
    );
  }

  const name = typeof recipe.name === 'string' ? plainText(recipe.name).slice(0, 120) : '';
  const rawIngredients = recipe.recipeIngredient ?? recipe.ingredients;
  const ingredients = (Array.isArray(rawIngredients) ? rawIngredients : [])
    .filter((i): i is string => typeof i === 'string')
    .map((i) => plainText(i).slice(0, MAX_LINE))
    .filter(Boolean)
    .slice(0, MAX_INGREDIENTS);
  if (!name || ingredients.length === 0) {
    throw new RecipeImportError(
      "That page's recipe data has no title or ingredients. Try adding the recipe by hand.",
    );
  }

  const prep = parseDuration(recipe.prepTime);
  const cook = parseDuration(recipe.cookTime);
  const totalMinutes =
    parseDuration(recipe.totalTime) ??
    (prep !== null || cook !== null ? (prep ?? 0) + (cook ?? 0) : null);

  return {
    name,
    servings: parseYield(recipe.recipeYield ?? recipe.yield),
    ingredients,
    totalMinutes,
    sourceUrl: url.toString(),
    siteName: siteNameFrom(html, recipe, url),
  };
}
