import { Pool, types } from 'pg';

// Return NUMERIC columns as JS numbers. Our numerics (package sizes, grams) are small
// and well within double precision; money is stored as integer cents.
types.setTypeParser(types.builtins.NUMERIC, (value) => Number(value));

export function createPool(connectionString: string): Pool {
  return new Pool({ connectionString, max: 5 });
}
