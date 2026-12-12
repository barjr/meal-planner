import 'dotenv/config';
import { z } from 'zod';

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    DATABASE_URL: z.string().url(),
    /** "mock" serves fixture stores and prices so everything runs without Kroger credentials. */
    KROGER_MODE: z.enum(['mock', 'live']).default('mock'),
    KROGER_CLIENT_ID: z.string().optional(),
    KROGER_CLIENT_SECRET: z.string().optional(),
    KROGER_BASE_URL: z.string().url().default('https://api.kroger.com/v1'),
    PRICE_TTL_HOURS: z.coerce.number().positive().default(24),
    /** Enables the Discover tab. Server-side only; never ship it in the app. */
    SPOONACULAR_API_KEY: z
      .string()
      .optional()
      .transform((s) => s || undefined),
    /**
     * USDA FoodData Central key, for calorie estimates on recipes the user adds
     * (free at https://fdc.nal.usda.gov/api-key-signup). Server-side only.
     */
    USDA_API_KEY: z
      .string()
      .optional()
      .transform((s) => s || undefined),
    /**
     * Where Kroger sends shoppers after they sign in: this server's /kroger/callback,
     * exactly as registered in the Kroger developer portal.
     */
    KROGER_REDIRECT_URI: z.string().url().optional(),
  })
  .refine((c) => c.KROGER_MODE === 'mock' || (c.KROGER_CLIENT_ID && c.KROGER_CLIENT_SECRET), {
    message: 'KROGER_CLIENT_ID and KROGER_CLIENT_SECRET are required when KROGER_MODE=live',
  });

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const result = schema.safeParse(env);
  if (!result.success) {
    const issues = result.error.issues.map(
      (i) => `  - ${i.path.join('.') || 'config'}: ${i.message}`,
    );
    throw new Error(`Invalid configuration:\n${issues.join('\n')}`);
  }
  return result.data;
}
