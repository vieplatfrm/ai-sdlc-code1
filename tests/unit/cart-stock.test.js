// Stock data for the cart (ADR-02).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Database = require("better-sqlite3");
const { openDatabase } = require("../../src/db/open");
const { seed } = require("../../src/db/seed");
const { createCatalogRepository } = require("../../src/catalog/repository");
const { catalogDb } = require("./catalog-db");

// The products table of PBI #1, with no stock column.
const OLD_SCHEMA = `CREATE TABLE products (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price_minor INTEGER NOT NULL CHECK (price_minor >= 0),
  currency TEXT NOT NULL, image_path TEXT);
INSERT INTO products (id, name, price_minor, currency)
  VALUES (7, 'Mug', 950, 'EUR');`;

function oldDatabaseFile(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shoplite-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "catalog.db");
  const db = new Database(file);
  db.exec(OLD_SCHEMA);
  db.close();
  return file;
}

test("TC-19 REQ-13: findStock reads 1 product with price and stock", () => {
  const db = catalogDb([{ name: "Mug", priceMinor: 950, stock: 5 }]);
  assert.deepEqual(createCatalogRepository(db).findStock([1]), [
    { id: 1, name: "Mug", price_minor: 950, currency: "EUR", stock: 5 },
  ]);
});

test("TC-19 REQ-13: findStock reads 50 IDs and leaves out missing IDs", () => {
  const products = Array.from({ length: 49 }, (_, i) => ({
    name: `Product ${i + 1}`,
    stock: i,
  }));
  const repository = createCatalogRepository(catalogDb(products));
  const ids = Array.from({ length: 50 }, (_, i) => i + 1);
  const rows = repository.findStock(ids);
  assert.deepEqual(
    rows.map((row) => row.id).sort((a, b) => a - b),
    ids.slice(0, 49),
  );
  assert.deepEqual(repository.findStock([999]), []);
  assert.deepEqual(repository.findStock([]), []);
});

test("TC-19 REQ-13: findStock reads the stock of each call", () => {
  const db = catalogDb([{ name: "Mug", stock: 5 }]);
  const repository = createCatalogRepository(db);
  assert.equal(repository.findStock([1])[0].stock, 5);
  db.prepare("UPDATE products SET stock = 0").run();
  assert.equal(repository.findStock([1])[0].stock, 0);
});

test("TC-20 REQ-13: an old file gets stock 0 and keeps its data", (t) => {
  const file = oldDatabaseFile(t);
  openDatabase(file).close();
  const db = openDatabase(file);
  t.after(() => db.close());
  assert.deepEqual(createCatalogRepository(db).findStock([7]), [
    { id: 7, name: "Mug", price_minor: 950, currency: "EUR", stock: 0 },
  ]);
});

test("TC-20 REQ-13: a stock below 0 is rejected", (t) => {
  const old = openDatabase(oldDatabaseFile(t));
  t.after(() => old.close());
  const fresh = catalogDb([{ name: "Mug" }]);
  for (const db of [old, fresh]) {
    assert.throws(
      () => db.prepare("UPDATE products SET stock = -1").run(),
      /CHECK constraint/,
    );
  }
});

test("REQ-13: the seed gives each product a stock of 1 or more", () => {
  const db = openDatabase(":memory:");
  seed(db, { count: 200 });
  const { low, high } = db
    .prepare("SELECT MIN(stock) AS low, MAX(stock) AS high FROM products")
    .get();
  assert.ok(low >= 1);
  assert.ok(high > low);
});
