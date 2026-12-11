import { createHash, randomBytes } from 'node:crypto';
import type { Pool } from 'pg';
import type { CustomerTokens } from '../kroger/customer';

/**
 * Signed-in Kroger shoppers. The app gets a random session id; we keep only its
 * SHA-256 hash, so a leaked database row can't be used as a session.
 */
export interface SessionStore {
  create(tokens: CustomerTokens): Promise<string>;
  get(sessionId: string): Promise<CustomerTokens | null>;
  update(sessionId: string, tokens: CustomerTokens): Promise<void>;
  delete(sessionId: string): Promise<void>;
}

export const newSecret = () => randomBytes(32).toString('base64url');
const hash = (id: string) => createHash('sha256').update(id).digest('hex');

export class PgSessionStore implements SessionStore {
  constructor(private readonly pool: Pool) {}

  async create(tokens: CustomerTokens): Promise<string> {
    const id = newSecret();
    await this.pool.query(
      `INSERT INTO kroger_sessions (id_hash, access_token, refresh_token, expires_at)
       VALUES ($1, $2, $3, to_timestamp($4 / 1000.0))`,
      [hash(id), tokens.accessToken, tokens.refreshToken, tokens.expiresAt],
    );
    return id;
  }

  async get(sessionId: string): Promise<CustomerTokens | null> {
    const { rows } = await this.pool.query<{
      access_token: string;
      refresh_token: string | null;
      expires_ms: string;
    }>(
      `UPDATE kroger_sessions SET last_used_at = now() WHERE id_hash = $1
       RETURNING access_token, refresh_token, (extract(epoch FROM expires_at) * 1000)::bigint AS expires_ms`,
      [hash(sessionId)],
    );
    const r = rows[0];
    return r
      ? {
          accessToken: r.access_token,
          refreshToken: r.refresh_token,
          expiresAt: Number(r.expires_ms),
        }
      : null;
  }

  async update(sessionId: string, tokens: CustomerTokens): Promise<void> {
    await this.pool.query(
      `UPDATE kroger_sessions
       SET access_token = $2, refresh_token = $3, expires_at = to_timestamp($4 / 1000.0)
       WHERE id_hash = $1`,
      [hash(sessionId), tokens.accessToken, tokens.refreshToken, tokens.expiresAt],
    );
  }

  async delete(sessionId: string): Promise<void> {
    await this.pool.query('DELETE FROM kroger_sessions WHERE id_hash = $1', [hash(sessionId)]);
  }
}

/** Same behaviour in memory, for tests. */
export class MemorySessionStore implements SessionStore {
  readonly rows = new Map<string, CustomerTokens>();

  async create(tokens: CustomerTokens) {
    const id = newSecret();
    this.rows.set(hash(id), tokens);
    return id;
  }
  async get(sessionId: string) {
    return this.rows.get(hash(sessionId)) ?? null;
  }
  async update(sessionId: string, tokens: CustomerTokens) {
    if (this.rows.has(hash(sessionId))) this.rows.set(hash(sessionId), tokens);
  }
  async delete(sessionId: string) {
    this.rows.delete(hash(sessionId));
  }
}
