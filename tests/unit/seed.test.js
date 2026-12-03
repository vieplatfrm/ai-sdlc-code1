const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { openDatabase } = require("../../src/db/open");
const { seed } = require("../../src/db/seed");
const { createCatalogRepository } = require("../../src/catalog/repository");

const SEED = path.join(__dirname, "..", "..", "src", "db", "seed.js");

function seeded(options) {
  const db = openDatabase(":memory:");
  seed(db, options);
  return { db, repo: createCatalogRepository(db) };
}

function count(db, sql) {
  return db.prepare(sql).pluck().get();
}

test("REQ-01 REQ-12: the sample data has pages and shared products", () => {
  const { db, repo } = seeded();
  assert.equal(repo.countProducts(), 45);
  assert.equal(repo.listCategories().length, 5);
  assert.equal(
    count(db, "SELECT COUNT(DISTINCT product_id) FROM product_categories"),
    45,
    "each product has 1 or more categories (BR-01)",
  );
  assert.ok(count(db, "SELECT COUNT(*) FROM product_categories") > 45);
});

test("REQ-10: the seed makes the asked number of rows", () => {
  const { db, repo } = seeded({ count: 100, categories: 7 });
  assert.equal(repo.countProducts(), 100);
  assert.equal(count(db, "SELECT COUNT(*) FROM categories"), 7);
});

test("REQ-01: the seed keeps data unless reset is set", () => {
  const { db, repo } = seeded({ count: 3 });
  assert.throws(() => seed(db, { count: 5 }), /--reset/);
  assert.equal(repo.countProducts(), 3);
  seed(db, { count: 5, reset: true });
  assert.equal(repo.countProducts(), 5);
});

test("REQ-01: bad seed numbers fail and write nothing", () => {
  const db = openDatabase(":memory:");
  for (const options of [
    { count: -1 },
    { count: 1.5 },
    { count: NaN },
    { categories: 0 },
  ]) {
    assert.throws(() => seed(db, options), /whole number/);
  }
  assert.equal(count(db, "SELECT COUNT(*) FROM categories"), 0);
});

test("REQ-01: the seed command writes the file in DB_PATH", (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shoplite-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "catalog.db");
  const run = (...args) =>
    spawnSync(process.execPath, [SEED, ...args], {
      env: { ...process.env, DB_PATH: file },
      encoding: "utf8",
    });

  const first = run("--count", "30", "--categories", "2");
  assert.equal(first.status, 0, first.stderr);
  const second = run();
  assert.equal(second.status, 1);
  assert.match(second.stderr, /--reset/);

  const db = openDatabase(file);
  assert.equal(createCatalogRepository(db).countProducts(), 30);
  db.close();
});
