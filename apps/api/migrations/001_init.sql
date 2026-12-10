-- Products: one row per Kroger product we buy. Recipes reference these, so each
-- ingredient is mapped to a specific product (and package size) exactly once.
CREATE TABLE products (
  id                TEXT PRIMARY KEY,
  name              TEXT NOT NULL,
  kroger_product_id TEXT UNIQUE,
  search_term       TEXT NOT NULL,
  package_size      NUMERIC(10, 2) NOT NULL CHECK (package_size > 0),
  unit              TEXT NOT NULL CHECK (unit IN ('g', 'ml', 'each')),
  section           TEXT NOT NULL,
  is_staple         BOOLEAN NOT NULL DEFAULT FALSE,
  contains          TEXT[] NOT NULL DEFAULT '{}',
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Ordered fallbacks when a product is missing or out of stock at the chosen store.
CREATE TABLE product_substitutes (
  product_id    TEXT NOT NULL REFERENCES products (id) ON DELETE CASCADE,
  substitute_id TEXT NOT NULL REFERENCES products (id) ON DELETE CASCADE,
  rank          INT  NOT NULL DEFAULT 1,
  PRIMARY KEY (product_id, substitute_id),
  CHECK (product_id <> substitute_id)
);

CREATE TABLE recipes (
  id                  TEXT PRIMARY KEY,
  name                TEXT NOT NULL,
  meal_type           TEXT NOT NULL CHECK (meal_type IN ('breakfast', 'lunch', 'dinner')),
  servings            INT  NOT NULL CHECK (servings > 0),
  calories            INT  NOT NULL CHECK (calories >= 0),
  protein_g           NUMERIC(6, 1) NOT NULL,
  carbs_g             NUMERIC(6, 1) NOT NULL,
  fat_g               NUMERIC(6, 1) NOT NULL,
  prep_minutes        INT  NOT NULL,
  steps               JSONB NOT NULL,
  -- Where the recipe came from; 'curated' today, other RecipeSources later.
  source              TEXT NOT NULL DEFAULT 'curated',
  creator_handle      TEXT,
  creator_profile_url TEXT,
  creator_video_url   TEXT,
  is_trending         BOOLEAN NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- A credit is all-or-nothing.
  CHECK (
    (creator_handle IS NULL AND creator_profile_url IS NULL AND creator_video_url IS NULL)
    OR (creator_handle IS NOT NULL AND creator_profile_url IS NOT NULL AND creator_video_url IS NOT NULL)
  )
);

CREATE TABLE recipe_ingredients (
  recipe_id  TEXT NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
  product_id TEXT NOT NULL REFERENCES products (id),
  position   INT  NOT NULL,
  quantity   NUMERIC(10, 2) NOT NULL CHECK (quantity > 0),
  display    TEXT NOT NULL,
  PRIMARY KEY (recipe_id, product_id)
);
CREATE INDEX recipe_ingredients_product_idx ON recipe_ingredients (product_id);

-- Prices per Kroger product per store. Refreshed when older than PRICE_TTL_HOURS.
CREATE TABLE price_cache (
  kroger_product_id   TEXT NOT NULL,
  location_id         TEXT NOT NULL,
  regular_price_cents INT,
  promo_price_cents   INT,
  stock               TEXT NOT NULL CHECK (stock IN ('in-stock', 'low', 'out-of-stock', 'unknown')),
  -- FALSE when Kroger doesn't carry the product at this store at all.
  found               BOOLEAN NOT NULL,
  fetched_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (kroger_product_id, location_id)
);
