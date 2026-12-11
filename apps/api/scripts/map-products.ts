/**
 * Maps our products to real Kroger productIds, with a human check in between.
 *
 *   pnpm kroger:map suggest <locationId>   -> writes product-mapping.json with candidates
 *   (check the file: "chosen" defaults to the cheapest candidate per ounce, fluid ounce
 *   or item; change it, or set it to null to skip)
 *   pnpm kroger:map apply                  -> saves the chosen ids to the database
 *
 * Candidates are sorted cheapest first by unit price at the given store, so store
 * brands usually win. Package sizes still come from our seed data, so check the
 * chosen candidate's size matches.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadConfig } from '../src/config';
import { createPool } from '../src/db/pool';
import { formatUnitPrice } from '@meal-planner/core';
import { createKrogerClient, sortByUnitPrice, type KrogerCatalogItem } from '../src/kroger';
import { ProductRepo } from '../src/products/productRepo';
import { seedProducts } from '../src/seed-data';

const FILE = path.resolve(process.cwd(), 'product-mapping.json');

interface MappingEntry {
  productId: string;
  name: string;
  current: string | null;
  /** Cheapest first by unit price. */
  candidates: Array<KrogerCatalogItem & { unitPrice: string | null }>;
  /** Cheapest candidate with a unit price, or null if none could be compared. */
  cheapest: string | null;
  chosen: string | null;
}

/** How many search results to compare per product. */
const CANDIDATES = 10;

export function buildEntry(
  product: { id: string; name: string; krogerProductId: string | null },
  found: readonly KrogerCatalogItem[],
): MappingEntry {
  const candidates = sortByUnitPrice(found).map((c) => ({
    ...c,
    unitPrice: c.pricePerUnit ? formatUnitPrice(c.pricePerUnit) : null,
  }));
  const cheapest = candidates[0]?.pricePerUnit ? candidates[0].krogerProductId : null;
  return {
    productId: product.id,
    name: product.name,
    current: product.krogerProductId,
    candidates,
    cheapest,
    chosen: cheapest ?? product.krogerProductId,
  };
}

async function main() {
  const [command = 'suggest', locationId] = process.argv.slice(2);
  const config = loadConfig();
  const pool = createPool(config.DATABASE_URL);
  const repo = new ProductRepo(pool);
  try {
    if (command === 'suggest') {
      if (config.KROGER_MODE !== 'live')
        console.warn('KROGER_MODE is mock: candidates will be fake.');
      if (!locationId)
        console.warn('No locationId: without a store there are no prices to compare.');
      const kroger = createKrogerClient(config, seedProducts);
      const entries: MappingEntry[] = [];
      for (const p of await repo.all()) {
        const entry = buildEntry(
          p,
          await kroger.searchProducts(p.searchTerm, locationId, CANDIDATES),
        );
        entries.push(entry);
        const best = entry.candidates[0];
        console.info(
          `${p.id}: ${entry.candidates.length} candidate(s)` +
            (entry.cheapest && best ? `, cheapest ${best.description} at ${best.unitPrice}` : ''),
        );
      }
      await writeFile(FILE, JSON.stringify(entries, null, 2));
      console.info(
        `\nWrote ${FILE}. Set "chosen" for each product, then run: pnpm kroger:map apply`,
      );
    } else if (command === 'apply') {
      const entries = JSON.parse(await readFile(FILE, 'utf8')) as MappingEntry[];
      let n = 0;
      for (const e of entries) {
        if (e.chosen && e.chosen !== e.current) {
          await repo.setKrogerId(e.productId, e.chosen);
          n += 1;
        }
      }
      console.info(`Mapped ${n} product(s).`);
    } else {
      throw new Error(`Unknown command "${command}". Use "suggest" or "apply".`);
    }
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
