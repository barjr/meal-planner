-- Recipes the user adds, by hand or with "Import from link". They live beside the
-- curated set and feed the same planner, shopping list and cart.
--
-- An imported recipe keeps only facts (title, ingredients, servings) and a link back
-- to the original page; its instructions and photos are never stored.
ALTER TABLE recipes
  ADD COLUMN source_url TEXT,
  ADD COLUMN source_site TEXT,
  -- Calories and macros estimated from the ingredients (USDA FoodData Central).
  ADD COLUMN nutrition_estimated BOOLEAN NOT NULL DEFAULT FALSE,
  -- Ingredient lines no product was found for; shown so the user knows to buy them.
  ADD COLUMN unpriced_ingredients JSONB NOT NULL DEFAULT '[]';

ALTER TABLE recipes ADD CONSTRAINT recipes_source_check CHECK (source IN ('curated', 'user'));
ALTER TABLE recipes ADD CONSTRAINT recipes_source_link_check CHECK (
  (source_url IS NULL AND source_site IS NULL)
  OR (source_url ~ '^https?://' AND source_site IS NOT NULL)
);
CREATE INDEX recipes_source_idx ON recipes (source);
