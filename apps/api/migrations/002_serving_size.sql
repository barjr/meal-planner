-- Plain-language size of one serving, e.g. "1 1/2 cups" or "2 tacos".
ALTER TABLE recipes ADD COLUMN serving_size TEXT;
