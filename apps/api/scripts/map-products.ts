/**
 * Maps our products to real Kroger productIds, with a human check in between.
 *
 *   pnpm kroger:map suggest [locationId]   -> writes product-mapping.json with candidates
 *   (edit the file: set "chosen" to the right krogerProductId, or leave null to skip)
 *   pnpm kroger:map apply                  -> saves the chosen ids to the database
 *
 * Package sizes still come from our seed data, so check the candidate's size matches.
 */
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadConfig } from '../src/config';
import { createPool } from '../src/db/pool';
import { createKrogerClient, type KrogerCatalogItem } from '../src/kroger';
import { ProductRepo } from '../src/products/productRepo';
import { seedProducts } from '../src/seed-data';

const FILE = path.resolve(process.cwd(), 'product-mapping.json');

interface MappingEntry {
  productId: string;
  name: string;
  current: string | null;
  candidates: KrogerCatalogItem[];
  chosen: string | null;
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
      const kroger = createKrogerClient(config, seedProducts);
      const entries: MappingEntry[] = [];
      for (const p of await repo.all()) {
        const candidates = await kroger.searchProducts(p.searchTerm, locationId, 5);
        entries.push({
          productId: p.id,
          name: p.name,
          current: p.krogerProductId,
          candidates,
          chosen: p.krogerProductId,
        });
        console.info(`${p.id}: ${candidates.length} candidate(s)`);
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

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
