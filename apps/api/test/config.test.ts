import { loadConfig } from '../src/config';

const base = { DATABASE_URL: 'postgres://u:p@localhost:5432/db' };

describe('loadConfig', () => {
  it('defaults to mock mode and production Kroger', () => {
    const c = loadConfig(base);
    expect(c.KROGER_MODE).toBe('mock');
    expect(c.KROGER_BASE_URL).toBe('https://api.kroger.com/v1');
    expect(c.PRICE_TTL_HOURS).toBe(24);
  });

  it('requires credentials in live mode', () => {
    expect(() => loadConfig({ ...base, KROGER_MODE: 'live' })).toThrow(/KROGER_CLIENT_ID/);
    expect(
      loadConfig({ ...base, KROGER_MODE: 'live', KROGER_CLIENT_ID: 'a', KROGER_CLIENT_SECRET: 'b' })
        .KROGER_MODE,
    ).toBe('live');
  });

  it('rejects a missing database URL', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL/);
  });
});
