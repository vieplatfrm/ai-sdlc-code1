// The order store of the checkout (PBI #55, T-03).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { openDatabase } = require("../../src/db/open");
const { placeOrder } = require("../../src/checkout/orders");

const DELIVERY = {
  fullName: "Ann Lee",
  street: "1 Made-up Road",
  city: "Nowhere",
  postalCode: "00000",
  country: "Utopia",
};

function setup(file = ":memory:") {
  const db = openDatabase(file);
  const add = db.prepare(
    "INSERT INTO products (id, name, price_minor, currency, stock) VALUES (?, ?, ?, 'EUR', ?)",
  );
  add.run(1, "Mug", 950, 5);
  add.run(2, "Plate", 400, 10);
  return db;
}

function order(overrides = {}) {
  return {
    lines: [{ productId: 1, quantity: 2 }],
    delivery: DELIVERY,
    token: "token-1",
    now: 1000,
    ...overrides,
  };
}

const stock = (db, id) =>
  db.prepare("SELECT stock FROM products WHERE id = ?").pluck().get(id);
const count = (db, table) =>
  db.prepare(`SELECT count(*) FROM ${table}`).pluck().get();

test("TC-16 REQ-06: a valid order stores the order and its lines", () => {
  const db = setup();
  const result = placeOrder(db, order());
  assert.equal(result.status, "placed");
  assert.equal(result.totalMinor, 1900);
  assert.equal(result.currency, "EUR");
  assert.equal(result.reference.length, 22);
  const row = db.prepare("SELECT * FROM orders").get();
  assert.equal(row.reference, result.reference);
  assert.equal(row.total_minor, 1900);
  assert.equal(row.payment_state, "unpaid");
  assert.equal(row.created_at, 1000);
  assert.equal(row.full_name, "Ann Lee");
  const lines = db.prepare("SELECT * FROM order_lines").all();
  assert.equal(lines.length, 1);
  assert.equal(lines[0].name, "Mug");
  assert.equal(lines[0].unit_minor, 950);
  assert.equal(lines[0].quantity, 2);
});

test("TC-17 REQ-06: the order keeps the price at placement", () => {
  const db = setup();
  placeOrder(db, order());
  db.prepare("UPDATE products SET price_minor = 1000 WHERE id = 1").run();
  assert.equal(
    db.prepare("SELECT unit_minor FROM order_lines").pluck().get(),
    950,
  );
});

test("TC-18 REQ-06: a price or total from the client is ignored", () => {
  const db = setup();
  const lines = [{ productId: 1, quantity: 2, unitMinor: 1, price: 1 }];
  const result = placeOrder(db, order({ lines, totalMinor: 1 }));
  assert.equal(result.totalMinor, 1900);
  assert.equal(
    db.prepare("SELECT total_minor FROM orders").pluck().get(),
    1900,
  );
});

test("TC-19 REQ-06: two orders get two references", () => {
  const db = setup();
  const a = placeOrder(db, order({ token: "a" }));
  const b = placeOrder(db, order({ token: "b" }));
  assert.notEqual(a.reference, b.reference);
});

test("TC-22 REQ-08: stock goes down by the quantity", () => {
  const db = setup();
  placeOrder(db, order());
  assert.equal(stock(db, 1), 3);
});

test("TC-23 REQ-08: a failed insert rolls back the stock change", () => {
  const db = setup();
  db.exec(`CREATE TRIGGER fail_lines BEFORE INSERT ON order_lines
    BEGIN SELECT RAISE(ABORT, 'store failed'); END`);
  assert.throws(() => placeOrder(db, order()), /store failed/);
  assert.equal(stock(db, 1), 5);
  assert.equal(count(db, "orders"), 0);
});

test("TC-25 REQ-09: a quantity above stock gives no order", () => {
  const db = setup();
  db.prepare("UPDATE products SET stock = 3 WHERE id = 1").run();
  const result = placeOrder(
    db,
    order({ lines: [{ productId: 1, quantity: 4 }] }),
  );
  assert.equal(result.status, "stock");
  assert.deepEqual(result.lines, [{ productId: 1, available: 3 }]);
  assert.equal(count(db, "orders"), 0);
  assert.equal(stock(db, 1), 3);
});

test("TC-26 REQ-09: a quantity equal to stock is accepted", () => {
  const db = setup();
  const result = placeOrder(
    db,
    order({ lines: [{ productId: 1, quantity: 5 }] }),
  );
  assert.equal(result.status, "placed");
  assert.equal(stock(db, 1), 0);
});

test("TC-27 REQ-09: two lines, one too large, change nothing", () => {
  const db = setup();
  const lines = [
    { productId: 2, quantity: 1 },
    { productId: 1, quantity: 9 },
  ];
  const result = placeOrder(db, order({ lines }));
  assert.equal(result.status, "stock");
  assert.deepEqual(result.lines, [{ productId: 1, available: 5 }]);
  assert.equal(stock(db, 1), 5);
  assert.equal(stock(db, 2), 10);
  assert.equal(count(db, "orders"), 0);
});

test("REQ-09: lines of the same product add up for the stock check", () => {
  const db = setup();
  const lines = [
    { productId: 1, quantity: 3 },
    { productId: 1, quantity: 3 },
  ];
  assert.equal(placeOrder(db, order({ lines })).status, "stock");
  assert.equal(stock(db, 1), 5);
});

test("TC-28 REQ-10: two orders for the last item give 1 order", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "orders-"));
  const file = path.join(dir, "shop.db");
  const first = setup(file);
  first.prepare("UPDATE products SET stock = 1 WHERE id = 1").run();
  const second = openDatabase(file);
  const lines = [{ productId: 1, quantity: 1 }];
  const a = placeOrder(first, order({ lines, token: "a" }));
  const b = placeOrder(second, order({ lines, token: "b" }));
  assert.deepEqual([a.status, b.status], ["placed", "stock"]);
  assert.deepEqual(b.lines, [{ productId: 1, available: 0 }]);
  assert.equal(count(first, "orders"), 1);
  first.close();
  second.close();
  fs.rmSync(dir, { recursive: true });
});

test("TC-29 REQ-10: the database refuses stock below 0", () => {
  const db = setup();
  assert.throws(() =>
    db.prepare("UPDATE products SET stock = -1 WHERE id = 1").run(),
  );
});

test("TC-30 TC-31 REQ-11: a removed product gives no order", () => {
  const db = setup();
  const lines = [
    { productId: 2, quantity: 1 },
    { productId: 99, quantity: 1 },
  ];
  const result = placeOrder(db, order({ lines }));
  assert.equal(result.status, "gone");
  assert.deepEqual(result.productIds, [99]);
  assert.equal(stock(db, 2), 10);
  assert.equal(count(db, "orders"), 0);
});

test("REQ-11: a gone product is reported before a stock problem", () => {
  const db = setup();
  const lines = [
    { productId: 1, quantity: 99 },
    { productId: 99, quantity: 1 },
  ];
  assert.equal(placeOrder(db, order({ lines })).status, "gone");
});

test("TC-33 REQ-12: a changed total gives no order and the new total", () => {
  const db = setup();
  db.prepare("UPDATE products SET price_minor = 1000 WHERE id = 1").run();
  const result = placeOrder(db, order({ seenTotal: 1900 }));
  assert.equal(result.status, "price_changed");
  assert.equal(result.totalMinor, 2000);
  assert.equal(stock(db, 1), 5);
  assert.equal(count(db, "orders"), 0);
});

test("REQ-12: a matching seen total places the order", () => {
  const db = setup();
  assert.equal(placeOrder(db, order({ seenTotal: 1900 })).status, "placed");
});

test("TC-35 REQ-13: the same token twice gives 1 order", () => {
  const db = setup();
  const a = placeOrder(db, order());
  const b = placeOrder(db, order());
  assert.equal(b.reference, a.reference);
  assert.equal(b.totalMinor, 1900);
  assert.equal(b.status, "placed");
  assert.equal(b.repeated, true);
  assert.equal(count(db, "orders"), 1);
  assert.equal(stock(db, 1), 3);
});

test("TC-36 REQ-13: different tokens give 2 orders", () => {
  const db = setup();
  placeOrder(db, order({ token: "a" }));
  placeOrder(db, order({ token: "b" }));
  assert.equal(count(db, "orders"), 2);
  assert.equal(stock(db, 1), 1);
});

test("REQ-13: a repeat with the token returns the order with no stock left", () => {
  const db = setup();
  const lines = [{ productId: 1, quantity: 5 }];
  const a = placeOrder(db, order({ lines }));
  const b = placeOrder(db, order({ lines }));
  assert.equal(b.reference, a.reference);
});

test("TC-39 REQ-15: a store error rolls back and throws", () => {
  const db = setup();
  db.exec(`CREATE TRIGGER fail_orders BEFORE INSERT ON orders
    BEGIN SELECT RAISE(ABORT, 'store failed'); END`);
  assert.throws(() => placeOrder(db, order()), /store failed/);
  assert.equal(stock(db, 1), 5);
  assert.equal(count(db, "orders"), 0);
});

test("TC-52 REQ-06: SQL text in a field is stored as text", () => {
  const db = setup();
  const delivery = { ...DELIVERY, city: "x'); DROP TABLE orders;--" };
  placeOrder(db, order({ delivery }));
  assert.equal(
    db.prepare("SELECT city FROM orders").pluck().get(),
    "x'); DROP TABLE orders;--",
  );
  assert.equal(count(db, "products"), 2);
});

test("an empty or bad line list throws and changes nothing", () => {
  const db = setup();
  for (const lines of [
    [],
    [{ productId: 1, quantity: 0 }],
    [{ productId: 1, quantity: 1.5 }],
    [{ productId: "1; DROP", quantity: 1 }],
  ]) {
    assert.throws(() => placeOrder(db, order({ lines })), RangeError);
  }
  assert.equal(count(db, "orders"), 0);
});
