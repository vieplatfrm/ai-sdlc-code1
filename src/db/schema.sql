-- Catalog tables and indexes (ADR-01). Safe to run again on the same file.
-- WAL mode lets the seed job write while the app reads.
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS products (
  id          INTEGER PRIMARY KEY,
  name        TEXT    NOT NULL,
  description TEXT    NOT NULL DEFAULT '',
  price_minor INTEGER NOT NULL CHECK (price_minor >= 0),
  currency    TEXT    NOT NULL,
  image_path  TEXT,
  -- open.js adds this column to a file that does not have it (PBI #2 ADR-02).
  stock       INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0)
);

CREATE TABLE IF NOT EXISTS categories (
  id   INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS product_categories (
  product_id  INTEGER NOT NULL REFERENCES products (id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
  PRIMARY KEY (product_id, category_id)
);

CREATE INDEX IF NOT EXISTS products_name
  ON products (name COLLATE NOCASE, id);

CREATE INDEX IF NOT EXISTS product_categories_category
  ON product_categories (category_id, product_id);

-- PBI #55: orders. Money is an integer in minor units. Time is epoch seconds.
-- product_id has no foreign key, so a product delete never blocks the cleanup.
CREATE TABLE IF NOT EXISTS orders (
  id             INTEGER PRIMARY KEY,
  reference      TEXT    NOT NULL UNIQUE,
  checkout_token TEXT    NOT NULL UNIQUE,
  created_at     INTEGER NOT NULL,
  total_minor    INTEGER NOT NULL CHECK (total_minor >= 0),
  currency       TEXT    NOT NULL,
  payment_state  TEXT    NOT NULL DEFAULT 'unpaid'
                 CHECK (payment_state IN ('unpaid', 'paid', 'failed')),
  full_name      TEXT    NOT NULL CHECK (length(full_name) BETWEEN 1 AND 100),
  street         TEXT    NOT NULL CHECK (length(street) BETWEEN 1 AND 100),
  city           TEXT    NOT NULL CHECK (length(city) BETWEEN 1 AND 100),
  postal_code    TEXT    NOT NULL CHECK (length(postal_code) BETWEEN 1 AND 100),
  country        TEXT    NOT NULL CHECK (length(country) BETWEEN 1 AND 100)
);

CREATE TABLE IF NOT EXISTS order_lines (
  order_id   INTEGER NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL,
  name       TEXT    NOT NULL,
  unit_minor INTEGER NOT NULL CHECK (unit_minor >= 0),
  quantity   INTEGER NOT NULL CHECK (quantity >= 1)
);

CREATE INDEX IF NOT EXISTS orders_created_at ON orders (created_at);

CREATE INDEX IF NOT EXISTS order_lines_order ON order_lines (order_id);

-- PBI #56: successful test payments only (REQ-05, REQ-11, REQ-14).
-- One payment for each order and one for each token. A failed payment has no row.
-- The cleanup of orders deletes the payment through the cascade.
CREATE TABLE IF NOT EXISTS payments (
  id            INTEGER PRIMARY KEY,
  order_id      INTEGER NOT NULL UNIQUE REFERENCES orders (id) ON DELETE CASCADE,
  payment_token TEXT    NOT NULL UNIQUE,
  amount_minor  INTEGER NOT NULL CHECK (amount_minor >= 0),
  created_at    INTEGER
);
