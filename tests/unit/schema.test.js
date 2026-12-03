const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { openDatabase } = require("../../src/db/open");

function tempDbPath(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shoplite-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, "catalog.db");
}

test("REQ-01: a file database uses WAL and opens two times", (t) => {
  const file = tempDbPath(t);
  openDatabase(file).close();
  const db = openDatabase(file);
  assert.equal(db.pragma("journal_mode", { simple: true }), "wal");
  db.close();
});

test("REQ-03 REQ-11: the ADR-01 indexes exist", () => {
  const db = openDatabase(":memory:");
  const indexes = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'index'")
    .all()
    .map((row) => row.name);
  assert.ok(indexes.includes("products_name"));
  assert.ok(indexes.includes("product_categories_category"));
});

test("REQ-12: a link to a missing product or category fails", () => {
  const db = openDatabase(":memory:");
  const insert = db.prepare(
    "INSERT INTO product_categories (product_id, category_id) VALUES (1, 1)",
  );
  assert.throws(() => insert.run(), /FOREIGN KEY/);
});
