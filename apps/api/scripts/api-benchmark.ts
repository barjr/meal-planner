/**
 * Measures the HTTP API end to end against a real Postgres database with the mock
 * Kroger client: how many Kroger requests the daily price cache saves, and request
 * latency for planning, swapping and re-pricing. Writes docs/measurements/api.md.
 *
 *   BENCH_DATABASE_URL=postgres://planner:planner@localhost:5432/meal_planner_bench \
 *     pnpm --filter @meal-planner/api measure:api
 *
 * The database at BENCH_DATABASE_URL is wiped and re-seeded, so never point it at
 * data you want to keep. Mock mode makes no network calls and uses no Kroger quota.
 * Kroger requests are counted as the live client would send them: one per batch of
 * up to 50 product ids.
 */
import type { AddressInfo } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createRandom, MEAL_TYPES, type Selection } from '@meal-planner/core';
import type { Pool } from 'pg';
import { seed } from '../seed/seed';
import { createApp } from '../src/app';
import { migrate } from '../src/db/migrate';
import { createPool } from '../src/db/pool';
import { PRODUCT_BATCH_SIZE } from '../src/kroger/liveClient';
import { MockKrogerClient } from '../src/kroger/mockClient';
import { PgPriceCache, type PriceCache } from '../src/prices/priceCache';
import { PriceService } from '../src/prices/priceService';
import { ProductRepo } from '../src/products/productRepo';
import { DbRecipeSource } from '../src/recipes/dbRecipeSource';
import { seedProducts } from '../src/seed-data';
import {
  createScenarioGenerator,
  mean,
  OWNED_STAPLES,
  pct,
  quantile,
  type Scenario,
} from './lib/scenarios';

const url = process.env.BENCH_DATABASE_URL;
const LOCATION = 'MOCK-001';
/** A simulated month of use: one planning session a day. */
const DAYS_SIMULATED = 30;
/** Each session: plan a week, browse swaps for this many slots, accept this many. */
const SWAP_BROWSES = 20;
const SWAPS_ACCEPTED = 5;
/** Households timed once the cache is warm: each plans, browses one swap and accepts it. */
const LATENCY_SAMPLES = Number(process.argv[2] ?? 300);

/** Counts Kroger traffic the way the live client would send it. */
class CountingKroger extends MockKrogerClient {
  requests = 0;
  productsFetched = 0;
  override async getQuotes(ids: readonly string[], locationId: string) {
    const unique = new Set(ids).size;
    this.requests += Math.ceil(unique / PRODUCT_BATCH_SIZE);
    this.productsFetched += unique;
    return super.getQuotes(ids, locationId);
  }
}

interface Harness {
  base: string;
  kroger: CountingKroger;
  setClock(d: Date): void;
  close(): Promise<void>;
}

/** Stores nothing, so every API call fetches every price from Kroger. */
const noCache: PriceCache = {
  get: async () => new Map(),
  put: async () => {},
};

async function start(pool: Pool, ttlHours: number | null): Promise<Harness> {
  let clock = new Date('2026-01-05T09:00:00Z');
  const kroger = new CountingKroger(seedProducts);
  const products = new ProductRepo(pool);
  const app = createApp({
    kroger,
    recipes: new DbRecipeSource(pool),
    prices: new PriceService({
      kroger,
      cache: ttlHours === null ? noCache : new PgPriceCache(pool),
      products,
      ttlHours: ttlHours ?? 0,
      quoteKey: (p) => p.krogerProductId ?? p.id,
      now: () => clock,
    }),
    products,
    krogerMode: 'mock',
  });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    base: `http://127.0.0.1:${port}`,
    kroger,
    setClock: (d) => (clock = d),
    close: () => new Promise((resolve) => server.close(() => resolve())),
  };
}

async function post<T>(h: Harness, route: string, body: unknown): Promise<{ ms: number; json: T }> {
  const t0 = performance.now();
  const res = await fetch(h.base + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as T;
  const ms = performance.now() - t0;
  if (!res.ok) throw new Error(`${route} ${res.status}: ${JSON.stringify(json)}`);
  return { ms, json };
}

let random = createRandom(7);
const slot = () => ({
  day: Math.floor(random() * 7),
  meal: MEAL_TYPES[Math.floor(random() * MEAL_TYPES.length)]!,
});

/** One planning session: plan, browse swaps, accept a few (each accept re-prices the plan). */
async function session(
  h: Harness,
  household: Scenario,
  browses = SWAP_BROWSES,
  accepts = SWAPS_ACCEPTED,
) {
  const body = {
    locationId: LOCATION,
    budgetCents: household.budgetCents,
    members: household.members,
    ownedStaples: OWNED_STAPLES,
  };
  const timings: Record<'plan' | 'swap' | 'evaluate', number[]> = {
    plan: [],
    swap: [],
    evaluate: [],
  };
  const plan = await post<{ selection: Selection }>(h, '/plans', { ...body, seed: 1 });
  timings.plan.push(plan.ms);
  let selection = plan.json.selection;
  for (let i = 0; i < browses; i++) {
    const at = slot();
    if (at.meal === 'lunch' && selection.lunch[at.day] === null) at.meal = 'dinner';
    const swap = await post<{ options: Array<{ recipeId: string; isCurrent: boolean }> }>(
      h,
      '/plans/swap-options',
      { ...body, selection, slot: at },
    );
    timings.swap.push(swap.ms);
    if (i < accepts) {
      const choice = swap.json.options.find((o) => !o.isCurrent);
      if (choice) {
        const next = structuredClone(selection);
        next[at.meal][at.day] = choice.recipeId;
        // Changing a dinner the next lunch eats as leftovers would be invalid here; skip.
        if (!(at.meal === 'dinner' && next.lunch[at.day + 1] === null)) {
          const ev = await post<{ selection: Selection }>(h, '/plans/evaluate', {
            ...body,
            selection: next,
          });
          timings.evaluate.push(ev.ms);
          selection = ev.json.selection;
        }
      }
    }
  }
  return timings;
}

async function simulateMonth(pool: Pool, ttlHours: number | null) {
  await pool.query('TRUNCATE price_cache');
  const h = await start(pool, ttlHours);
  // Same households, times and swaps in both runs.
  const households = createScenarioGenerator();
  random = createRandom(7);
  let requests = 0;
  try {
    for (let day = 0; day < DAYS_SIMULATED; day++) {
      // Sessions start at a random time between 7 AM and 10 PM, like a real person.
      const minute = 7 * 60 + Math.floor(random() * 15 * 60);
      h.setClock(new Date(Date.UTC(2026, 0, 5 + day, 0, minute)));
      const t = await session(h, households());
      requests += t.plan.length + t.swap.length + t.evaluate.length;
    }
  } finally {
    await h.close();
  }
  return { requests, krogerRequests: h.kroger.requests, productsFetched: h.kroger.productsFetched };
}

async function main() {
  if (!url) {
    console.error('Set BENCH_DATABASE_URL to a database this script may wipe.');
    process.exitCode = 1;
    return;
  }
  const pool = createPool(url);
  try {
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await migrate(pool);
    const client = await pool.connect();
    try {
      await seed(client);
    } finally {
      client.release();
    }

    // 1. Kroger traffic over a simulated month, with the daily cache and without any cache.
    const cached = await simulateMonth(pool, 24);
    const uncached = await simulateMonth(pool, null);
    const keysPerRequest = uncached.productsFetched / uncached.requests;
    const hitRate = 1 - cached.productsFetched / (cached.requests * keysPerRequest);

    // 2. Latency with a warm cache, over many different households.
    await pool.query('TRUNCATE price_cache');
    const h = await start(pool, 24);
    const households = createScenarioGenerator(4242);
    await session(h, households()); // warm-up: JIT and connection pool, not timed
    const timings = { plan: [] as number[], swap: [] as number[], evaluate: [] as number[] };
    let cold = 0;
    try {
      // Cold first request: cache emptied, so the plan request also fetches and stores prices.
      await pool.query('TRUNCATE price_cache');
      cold = (
        await post(h, '/plans', {
          locationId: LOCATION,
          budgetCents: 12000,
          members: [
            { name: 'A', dailyCalories: 2000, restrictions: [] },
            { name: 'B', dailyCalories: 2000, restrictions: [] },
          ],
          ownedStaples: OWNED_STAPLES,
        })
      ).ms;
      for (let i = 0; i < LATENCY_SAMPLES; i++) {
        const t = await session(h, households(), 1, 1);
        timings.plan.push(...t.plan);
        timings.swap.push(...t.swap);
        timings.evaluate.push(...t.evaluate);
      }
    } finally {
      await h.close();
    }

    const ms = (x: number) => `${x.toFixed(0)} ms`;
    const row = (label: string, xs: number[]) =>
      `| ${label} | ${xs.length} | ${ms(quantile(xs, 0.5))} | ${ms(quantile(xs, 0.95))} | ${ms(quantile(xs, 0.99))} |`;
    const perPlanUncached = uncached.krogerRequests / DAYS_SIMULATED;
    const perPlanCached = cached.krogerRequests / DAYS_SIMULATED;

    const lines = [
      '# API measurements',
      '',
      `Generated by \`pnpm --filter @meal-planner/api measure:api\` on ${new Date().toISOString().slice(0, 10)}`,
      `(Node ${process.version}, ${process.platform}). The API ran in-process against PostgreSQL with`,
      'the mock Kroger client, so no Kroger quota was used and no Kroger network time is included.',
      'Kroger requests are counted as the live client sends them: one request per 50 products.',
      '',
      '## Kroger requests saved by the daily price cache',
      '',
      `A simulated month: one planning session a day for ${DAYS_SIMULATED} days at one store. Each session`,
      `plans a week, browses swaps for ${SWAP_BROWSES} meals and accepts up to ${SWAPS_ACCEPTED} of them; every one of`,
      `those API calls needs prices for all ${Math.round(keysPerRequest)} products the recipes use.`,
      '',
      '| Metric | No cache | Daily cache (24 h) |',
      '| --- | --- | --- |',
      `| API calls served | ${uncached.requests} | ${cached.requests} |`,
      `| Kroger requests | ${uncached.krogerRequests} | **${cached.krogerRequests}** |`,
      `| Kroger requests per planning session | ${perPlanUncached.toFixed(1)} | ${perPlanCached.toFixed(1)} |`,
      `| Price lookups served from cache | 0% | **${pct(hitRate)}** |`,
      `| Reduction in Kroger requests | | **${pct(1 - cached.krogerRequests / uncached.krogerRequests)}** |`,
      '',
      '## Latency (warm cache)',
      '',
      'Wall-clock time per HTTP request over loopback, including JSON parsing, the Postgres reads,',
      'planning and response serialization, across many different households.',
      '',
      '| Endpoint | Requests | p50 | p95 | p99 |',
      '| --- | --- | --- | --- | --- |',
      row('`POST /plans` (generate a week)', timings.plan),
      row('`POST /plans/swap-options` (all swaps for one meal)', timings.swap),
      row('`POST /plans/evaluate` (re-price after a swap)', timings.evaluate),
      row('All three', [...timings.plan, ...timings.swap, ...timings.evaluate]),
      '',
      `First \`POST /plans\` of the day, with an empty cache (fetch and store every price): ${ms(cold)}.`,
      '',
    ];

    const dir = path.resolve(__dirname, '../../../docs/measurements');
    await mkdir(dir, { recursive: true });
    const out = path.join(dir, 'api.md');
    await writeFile(out, lines.join('\n'));
    console.info(lines.join('\n'));
    console.info(`Wrote ${out}`);
    console.info(`Mean warm request: ${ms(mean([...timings.plan, ...timings.swap]))}`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
