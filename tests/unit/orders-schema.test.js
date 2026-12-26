// PBI 55 T-01: the order tables, the reference and the cleanup setting (REQ-06, REQ-07).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const Database = require("better-sqlite3");
const { openDatabase } = require("../../src/db/open");
const { newReference } = require("../../src/checkout/reference");
const { loadConfig, ConfigError } = require("../../src/config");
const { runBackup } = require("../../src/deploy/backup");
const { tempDir } = require("./backup-db");

const DELIVERY = ["Ann", "1 Main St", "Paris", "75001", "France"];

function addOrder(db, token, ref = `ref-${token}`) {
  const info = db
    .prepare(
      `INSERT INTO orders (reference, checkout_token, created_at, total_minor,
         currency, full_name, street, city, postal_code, country)
       VALUES (?, ?, 1000, 1900, 'EUR', ?, ?, ?, ?, ?)`,
    )
    .run(ref, token, ...DELIVERY);
  return Number(info.lastInsertRowid);
}

function addLine(db, orderId, quantity = 2) {
  db.prepare(
    "INSERT INTO order_lines (order_id, product_id, name, unit_minor, quantity) VALUES (?, 1, 'Mug', 950, ?)",
  ).run(orderId, quantity);
}

test("TC-19 REQ-06: the order has state unpaid and unique reference and token", () => {
  const db = openDatabase(":memory:");
  const id = addOrder(db, "t1", "r1");
  assert.equal(
    db.prepare("SELECT payment_state FROM orders WHERE id = ?").get(id)
      .payment_state,
    "unpaid",
  );
  assert.throws(() => addOrder(db, "t2", "r1"), /UNIQUE/);
  assert.throws(() => addOrder(db, "t1", "r2"), /UNIQUE/);
});

test("REQ-06: the order tables reject bad values", () => {
  const db = openDatabase(":memory:");
  const id = addOrder(db, "t1");
  assert.throws(() => addLine(db, id, 0), /CHECK/);
  assert.throws(
    () => db.prepare("UPDATE orders SET payment_state = 'x'").run(),
    /CHECK/,
  );
  assert.throws(() => db.prepare("UPDATE orders SET city = ''").run(), /CHECK/);
  assert.throws(
    () => db.prepare("UPDATE orders SET city = ?").run("x".repeat(101)),
    /CHECK/,
  );
});

test("REQ-06: deleting an order deletes its lines, and the index exists", () => {
  const db = openDatabase(":memory:");
  const id = addOrder(db, "t1");
  addLine(db, id);
  db.prepare("DELETE FROM orders WHERE id = ?").run(id);
  assert.equal(db.prepare("SELECT count(*) AS n FROM order_lines").get().n, 0);
  const index = db
    .prepare(
      "SELECT 1 FROM sqlite_master WHERE type='index' AND name='orders_created_at'",
    )
    .get();
  assert.ok(index);
});

test("REQ-06: a product delete does not touch order lines", () => {
  const db = openDatabase(":memory:");
  db.prepare(
    "INSERT INTO products (id, name, price_minor, currency, stock) VALUES (1, 'Mug', 950, 'EUR', 5)",
  ).run();
  addLine(db, addOrder(db, "t1"));
  db.prepare("DELETE FROM products WHERE id = 1").run();
  assert.equal(db.prepare("SELECT count(*) AS n FROM order_lines").get().n, 1);
});

test("REQ-06: a file from before PBI 55 keeps its data and gets the tables", (t) => {
  const file = path.join(tempDir(t), "old.db");
  const old = new Database(file);
  old.exec(
    `CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT NOT NULL,
       description TEXT NOT NULL DEFAULT '', price_minor INTEGER NOT NULL,
       currency TEXT NOT NULL, image_path TEXT,
       stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0));
     INSERT INTO products (name, price_minor, currency, stock) VALUES ('Mug', 950, 'EUR', 5);`,
  );
  old.close();
  const db = openDatabase(file);
  assert.equal(db.prepare("SELECT stock FROM products").get().stock, 5);
  addOrder(db, "t1");
  db.close();
  const again = openDatabase(file);
  assert.equal(again.prepare("SELECT count(*) AS n FROM orders").get().n, 1);
  again.close();
});

test("TC-20 REQ-07: newReference gives 22 base64url characters", () => {
  for (let i = 0; i < 50; i += 1) {
    assert.match(newReference(), /^[A-Za-z0-9_-]{22}$/);
  }
});

test("TC-21 REQ-07: newReference uses 16 random bytes and has no duplicates", (t) => {
  const spy = t.mock.method(crypto, "randomBytes");
  newReference();
  assert.equal(spy.mock.calls.length, 1);
  assert.equal(spy.mock.calls[0].arguments[0], 16);
  spy.mock.restore();
  const seen = new Set();
  for (let i = 0; i < 1000; i += 1) seen.add(newReference());
  assert.equal(seen.size, 1000);
});

test("REQ-16: CLEANUP_INTERVAL_MIN is 60 when unset and takes 1 to 1440", () => {
  assert.equal(loadConfig({}).cleanupIntervalMin, 60);
  for (const value of [1, 60, 1440]) {
    assert.equal(
      loadConfig({ CLEANUP_INTERVAL_MIN: String(value) }).cleanupIntervalMin,
      value,
    );
  }
});

test("REQ-16: a bad CLEANUP_INTERVAL_MIN stops the configuration", () => {
  for (const value of ["0", "1441", "-1", "abc", "", "1.5"]) {
    assert.throws(
      () => loadConfig({ CLEANUP_INTERVAL_MIN: value }),
      (err) =>
        err instanceof ConfigError &&
        err.message.includes("CLEANUP_INTERVAL_MIN"),
      `value "${value}"`,
    );
  }
});

test("TC-46 REQ-16: the backup copy has no rows in orders and order_lines", async (t) => {
  const root = tempDir(t);
  const dbPath = path.join(root, "catalog.db");
  const db = openDatabase(dbPath);
  const id = addOrder(db, "t1");
  addLine(db, id);
  db.close();
  const dir = path.join(root, "backups");
  fs.mkdirSync(dir);
  const copy = await runBackup({
    dbPath,
    dir,
    keep: 7,
    now: new Date("2026-12-08T10:00:00Z"),
  });
  const out = new Database(copy, { readonly: true });
  try {
    for (const table of ["orders", "order_lines"]) {
      assert.equal(
        out.prepare(`SELECT count(*) AS n FROM ${table}`).get().n,
        0,
        table,
      );
    }
  } finally {
    out.close();
  }
  const bytes = fs.readFileSync(copy);
  assert.equal(bytes.includes("1 Main St"), false);
});
