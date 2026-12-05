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
