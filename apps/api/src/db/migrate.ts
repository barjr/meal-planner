import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Pool } from 'pg';
import { loadConfig } from '../config';
import { createPool } from './pool';

const MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations');

/**
 * Minimal forward-only migration runner: applies each *.sql file in name order,
 * once, inside a transaction. Small enough to read in a minute, which beats
 * pulling in a framework for a handful of files.
 */
export async function migrate(
  pool: Pool,
  log: (msg: string) => void = () => {},
): Promise<string[]> {
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  const { rows } = await pool.query<{ name: string }>('SELECT name FROM schema_migrations');
  const applied = new Set(rows.map((r) => r.name));
  const files = (await readdir(MIGRATIONS_DIR)).filter((f) => f.endsWith('.sql')).sort();
  const ran: string[] = [];

  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = await readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
      await client.query('COMMIT');
      log(`applied ${file}`);
      ran.push(file);
    } catch (err) {
      await client.query('ROLLBACK');
      throw new Error(`Migration ${file} failed: ${(err as Error).message}`);
    } finally {
      client.release();
    }
  }
  return ran;
}

if (require.main === module) {
  const pool = createPool(loadConfig().DATABASE_URL);
  migrate(pool, console.info)
    .then((ran) => console.info(ran.length ? `${ran.length} migration(s) applied` : 'Up to date'))
    .catch((err) => {
      console.error(err);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
