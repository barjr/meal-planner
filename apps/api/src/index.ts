import { loadConfig } from './config';
import { createApp } from './app';
import { createPool } from './db/pool';
import { createKrogerClient } from './kroger';
import { PgPriceCache } from './prices/priceCache';
import { PriceService } from './prices/priceService';
import { ProductRepo } from './products/productRepo';
import { SpoonacularClient } from './discover/spoonacular';
import { PgSessionStore } from './cart/sessions';
import { LiveKrogerCustomerClient, MockKrogerCustomerClient } from './kroger/customer';
import { DbRecipeSource } from './recipes/dbRecipeSource';
import { seedProducts } from './seed-data';
import { UsdaFoodLookup } from './userRecipes/nutrition';
import { PgUserRecipeStore } from './userRecipes/pgUserRecipeStore';
import { createSafeFetch } from './userRecipes/safeFetch';

const config = loadConfig();
const pool = createPool(config.DATABASE_URL);
const products = new ProductRepo(pool);
const kroger = createKrogerClient(config, seedProducts);
const live = config.KROGER_MODE === 'live';

const prices = new PriceService({
  kroger,
  cache: new PgPriceCache(pool),
  products,
  ttlHours: config.PRICE_TTL_HOURS,
  quoteKey: (p) => (live ? p.krogerProductId : (p.krogerProductId ?? p.id)),
  log: console.warn,
});

const app = createApp({
  kroger,
  recipes: new DbRecipeSource(pool),
  prices,
  products,
  krogerMode: config.KROGER_MODE,
  discover: new SpoonacularClient(config.SPOONACULAR_API_KEY),
  userRecipes: {
    store: new PgUserRecipeStore(pool),
    foods: config.USDA_API_KEY ? new UsdaFoodLookup(config.USDA_API_KEY) : null,
    fetchPage: createSafeFetch(),
  },
  cart: {
    customer: live
      ? new LiveKrogerCustomerClient({
          clientId: config.KROGER_CLIENT_ID!,
          clientSecret: config.KROGER_CLIENT_SECRET!,
          baseUrl: config.KROGER_BASE_URL,
        })
      : new MockKrogerCustomerClient(),
    sessions: new PgSessionStore(pool),
    redirectUri: config.KROGER_REDIRECT_URI ?? `http://localhost:${config.PORT}/kroger/callback`,
  },
});

app.listen(config.PORT, () => {
  console.info(
    `API listening on http://localhost:${config.PORT} (Kroger mode: ${config.KROGER_MODE})`,
  );
});
