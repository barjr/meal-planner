-- Shoppers signed in to Kroger for "add to cart". Tokens stay on the server; the app
-- holds a random session id, stored here only as its SHA-256 hash.
CREATE TABLE kroger_sessions (
  id_hash        TEXT PRIMARY KEY,
  access_token   TEXT NOT NULL,
  refresh_token  TEXT,
  expires_at     TIMESTAMPTZ NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
