// The order read (PBI #57, T-02): TC-04, TC-10, TC-31, TC-32, TC-33, TC-34.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { openDatabase } = require("../../src/db/open");
const { readOrderByReference } = require("../../src/orders/repository");

const SOURCE_FILE = path.join(__dirname, "../../src/orders/repository.js");
const REF = "AAAAAAAAAAAAAAAAAAAAAA";

function setup() {
  const db = openDatabase(":memory:");
  db.prepare(
    "INSERT INTO products (id, name, price_minor, currency, stock) VALUES (1, 'Mug', 950, 'EUR', 3)",
  ).run();
  db.prepare(
    `INSERT INTO orders (id, reference, checkout_token, created_at, total_minor,
       currency, payment_state, full_name, street, city, postal_code, country)
     VALUES (1, ?, 't1', 1000, 1900, 'EUR', 'unpaid', 'Ann Lee', '1 Test Road',
       'Nowhere', '00000', 'Utopia')`,
  ).run(REF);
  const line = db.prepare(
    "INSERT INTO order_lines (order_id, product_id, name, unit_minor, quantity) VALUES (1, ?, ?, ?, ?)",
  );
  line.run(1, "Mug", 950, 2);
  line.run(2, "Plate", 400, 1);
  return db;
}

test("TC-04, TC-10: lines keep the stored price after a catalog change", () => {
  const db = setup();
  db.prepare("UPDATE products SET price_minor = 1200 WHERE id = 1").run();
  const order = readOrderByReference(db, REF);
  assert.equal(order.reference, REF);
  assert.equal(order.totalMinor, 1900);
  assert.equal(order.currency, "EUR");
  assert.equal(order.paymentState, "unpaid");
  assert.deepEqual(order.lines, [
    { name: "Mug", unitMinor: 950, quantity: 2, lineMinor: 1900 },
    { name: "Plate", unitMinor: 400, quantity: 1, lineMinor: 400 },
  ]);
});

test("REQ-06: no row gives null, a deleted order too", () => {
  const db = setup();
  assert.equal(readOrderByReference(db, "BBBBBBBBBBBBBBBBBBBBBB"), null);
  db.prepare("DELETE FROM orders WHERE id = 1").run();
  assert.equal(readOrderByReference(db, REF), null);
});

test("TC-31: the result holds no delivery detail", () => {
  const text = JSON.stringify(readOrderByReference(setup(), REF));
  for (const secret of [
    "1 Test Road",
    "Ann Lee",
    "Nowhere",
    "00000",
    "Utopia",
  ]) {
    assert.ok(!text.includes(secret), secret);
  }
});

test("TC-32: the SQL names no delivery column and no star", () => {
  const source = fs.readFileSync(SOURCE_FILE, "utf8");
  for (const column of [
    "full_name",
    "street",
    "city",
    "postal_code",
    "country",
  ]) {
    assert.ok(!source.includes(column), column);
  }
  assert.ok(!/SELECT\s+\*/i.test(source));
});

test("TC-33: five reads change no row and no stock", () => {
  const db = setup();
  const snapshot = () =>
    JSON.stringify([
      db.prepare("SELECT * FROM orders").all(),
      db.prepare("SELECT * FROM order_lines").all(),
      db.prepare("SELECT stock FROM products WHERE id = 1").pluck().get(),
    ]);
  const before = snapshot();
  for (let i = 0; i < 5; i += 1) readOrderByReference(db, REF);
  assert.equal(snapshot(), before);
  assert.ok(before.endsWith("3]"));
});

test("TC-34: the source has only SELECT statements", () => {
  const source = fs.readFileSync(SOURCE_FILE, "utf8");
  assert.ok(
    !/\b(INSERT|UPDATE|DELETE|DROP|ALTER|REPLACE|CREATE)\b/.test(source),
  );
  assert.ok(/SELECT/.test(source));
});

test("a reference is a bound parameter", () => {
  const db = setup();
  assert.equal(readOrderByReference(db, "' OR '1'='1"), null);
  assert.equal(db.prepare("SELECT count(*) FROM orders").pluck().get(), 1);
});
