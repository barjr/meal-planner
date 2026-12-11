-- Snacks are a fourth meal type: each person eats 0-3 whole servings a day.
ALTER TABLE recipes DROP CONSTRAINT recipes_meal_type_check;
ALTER TABLE recipes ADD CONSTRAINT recipes_meal_type_check
  CHECK (meal_type IN ('breakfast', 'lunch', 'dinner', 'snack'));
