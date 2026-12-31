// PBI 56 T-01: the payments table (REQ-05, REQ-12, REQ-14; TC-45, TC-46, TC-47).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");
const { openDatabase } = require("../../src/db/open");
const { runBackup } = require("../../src/deploy/backup");
const { tempDir } = require("./backup-db");

function addOrder(db, token, createdAt = 1000) {
  const info = db
    .prepare(
      `INSERT INTO orders (reference, checkout_token, created_at, total_minor,
         currency, full_name, street, city, postal_code, country)
       VALUES (?, ?, ?, 1900, 'EUR', 'Ann', '1 Main St', 'Paris', '75001', 'France')`,
    )
    .run(`ref-${token}`, token, createdAt);
  return Number(info.lastInsertRowid);
}

function addPayment(db, orderId, token, amount = 1900) {
  db.prepare(
    `INSERT INTO payments (order_id, payment_token, amount_minor, created_at)
     VALUES (?, ?, ?, 2000)`,
  ).run(orderId, token, amount);
}

function count(db, table) {
  return db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;
}

test("REQ-05: a payment row has a token, an amount and a time", () => {
  const db = openDatabase(":memory:");
  const id = addOrder(db, "t1");
  addPayment(db, id, "p".repeat(22));
  const row = db.prepare("SELECT * FROM payments").get();
  assert.equal(row.order_id, id);
  assert.equal(row.amount_minor, 1900);
  assert.equal(row.created_at, 2000);
});

test("REQ-11: one payment for each order and one for each token", () => {
  const db = openDatabase(":memory:");
  const a = addOrder(db, "t1");
  const b = addOrder(db, "t2");
  addPayment(db, a, "a".repeat(22));
  assert.throws(() => addPayment(db, a, "b".repeat(22)), /UNIQUE/);
  assert.throws(() => addPayment(db, b, "a".repeat(22)), /UNIQUE/);
});

test("REQ-12: the table rejects a negative amount and an unknown order", () => {
  const db = openDatabase(":memory:");
  const id = addOrder(db, "t1");
  assert.throws(() => addPayment(db, id, "a".repeat(22), -1), /CHECK/);
  assert.throws(() => addPayment(db, 999, "a".repeat(22)), /FOREIGN KEY/);
});

test("TC-46 REQ-14: deleting an order deletes its payment", () => {
  const db = openDatabase(":memory:");
  const id = addOrder(db, "t1");
  addPayment(db, id, "a".repeat(22));
  db.prepare("DELETE FROM orders WHERE id = ?").run(id);
  assert.equal(count(db, "payments"), 0);
});

test("TC-45 REQ-14: an old file keeps its orders and gets the table", (t) => {
  const file = path.join(tempDir(t), "old.db");
  const first = openDatabase(file);
  addOrder(first, "t1");
  first.exec("DROP TABLE payments");
  first.close();
  const db = openDatabase(file);
  assert.equal(count(db, "orders"), 1);
  assert.equal(count(db, "payments"), 0);
  addPayment(db, 1, "a".repeat(22));
  db.close();
  const again = openDatabase(file);
  assert.equal(count(again, "payments"), 1);
  again.close();
});

test("TC-47 REQ-05: the backup copy has no rows in payments", async (t) => {
  const root = tempDir(t);
  const dbPath = path.join(root, "catalog.db");
  const db = openDatabase(dbPath);
  addPayment(db, addOrder(db, "t1"), "SECRET-TOKEN-".padEnd(22, "x"));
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
    assert.equal(count(out, "payments"), 0);
    assert.equal(count(out, "orders"), 0);
  } finally {
    out.close();
  }
  assert.equal(fs.readFileSync(copy).includes("SECRET-TOKEN-"), false);
});
