// GET /orders/:reference (PBI #57, T-05): REQ-01, REQ-05 to REQ-07, REQ-09, REQ-11.
const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { createApp } = require("../../src/app");
const { loadConfig } = require("../../src/config");
const { catalogDb } = require("./catalog-db");

const REF = "AbCdEfGhIjKlMnOpQrStUv";
const OTHER = "ZyXwVuTsRqPoNmLkJiHgFe";
const HEADERS = {
  "cache-control": "no-store",
  "x-robots-tag": "noindex",
  "referrer-policy": "no-referrer",
};

function setup() {
  const db = catalogDb([{ name: "Mug", priceMinor: 950, stock: 3 }]);
  db.prepare(
    `INSERT INTO orders (id, reference, checkout_token, created_at, total_minor,
       currency, full_name, street, city, postal_code, country)
     VALUES (1, ?, 'TOKEN', 1, 1900, 'EUR', 'Ann Lee', '1 Test Road', 'Town', '0', 'Utopia')`,
  ).run(REF);
  db.prepare(
    "INSERT INTO order_lines (order_id, product_id, name, unit_minor, quantity) VALUES (1, 1, 'Mug', 950, 2)",
  ).run();
  const logged = [];
  const logger = {
    error: (...a) => logged.push(a),
    info: (...a) => logged.push(a),
  };
  const app = createApp({ config: loadConfig({}), db, logger });
  return { app, db, logged };
}

function hasHeaders(res) {
  for (const [name, value] of Object.entries(HEADERS)) {
    assert.equal(res.headers[name], value, name);
  }
}

test("TC-02: an order opens with no session", async () => {
  const { app } = setup();
  const res = await request(app).get(`/orders/${REF}`);
  assert.equal(res.status, 200);
  assert.ok(res.text.includes("Mug"));
  assert.ok(res.text.includes("19.00 EUR"));
  hasHeaders(res);
});

test("TC-19: the payment state is current", async () => {
  const { app, db } = setup();
  assert.ok((await request(app).get(`/orders/${REF}`)).text.includes("unpaid"));
  db.prepare("UPDATE orders SET payment_state = 'paid'").run();
  assert.ok((await request(app).get(`/orders/${REF}`)).text.includes("paid"));
});

test("TC-24, TC-25, TC-29: unknown and malformed give the same 404", async () => {
  const { app } = setup();
  const a = await request(app).get(`/orders/${OTHER}`);
  const b = await request(app).get("/orders/abc");
  const c = await request(app).get(`/orders/${"x".repeat(200)}`);
  for (const res of [a, b, c]) {
    assert.equal(res.status, 404);
    assert.ok(res.text.includes("Order not found"));
    hasHeaders(res);
  }
  assert.equal(a.text, b.text);
  assert.equal(a.text, c.text);
  assert.ok(!a.text.includes(OTHER));
});

test("TC-41: an injection text gives 404 and keeps the tables", async () => {
  const { app, db } = setup();
  for (const text of ["' OR '1'='1", "a'; DROP TABLE orders;--"]) {
    const res = await request(app).get(`/orders/${encodeURIComponent(text)}`);
    assert.equal(res.status, 404);
  }
  assert.equal(db.prepare("SELECT COUNT(*) FROM orders").pluck().get(), 1);
});

test("TC-31: no delivery detail on the page", async () => {
  const { app } = setup();
  const res = await request(app).get(`/orders/${REF}`);
  for (const text of ["1 Test Road", "Ann Lee", "Town", "Utopia"]) {
    assert.ok(!res.text.includes(text), text);
  }
});

test("TC-33: five reads change nothing", async () => {
  const { app, db } = setup();
  const dump = () =>
    JSON.stringify([
      db.prepare("SELECT * FROM orders").all(),
      db.prepare("SELECT * FROM order_lines").all(),
      db.prepare("SELECT * FROM products").all(),
    ]);
  const before = dump();
  for (let i = 0; i < 5; i += 1) await request(app).get(`/orders/${REF}`);
  assert.equal(dump(), before);
});

test("TC-38, TC-44: write methods give 405 with the headers", async () => {
  const { app, db } = setup();
  for (const method of ["post", "put", "patch", "delete"]) {
    const res = await request(app)[method](`/orders/${REF}`);
    assert.equal(res.status, 405, method);
    assert.equal(res.headers.allow, "GET, HEAD");
    hasHeaders(res);
  }
  assert.equal(db.prepare("SELECT COUNT(*) FROM orders").pluck().get(), 1);
});

test("TC-38, TC-44: a database error gives 503 with no data and no log of the reference", async () => {
  const { app, db, logged } = setup();
  db.exec("ALTER TABLE order_lines RENAME TO gone");
  const res = await request(app).get(`/orders/${REF}`);
  assert.equal(res.status, 503);
  assert.ok(res.text.includes("Order not shown. Try again"));
  assert.ok(!res.text.includes(REF));
  assert.ok(!/at .*\.js/.test(res.text));
  hasHeaders(res);
  assert.ok(!JSON.stringify(logged).includes(REF));
});

test("TC-38: an unknown payment state gives 503", async () => {
  const { app, db } = setup();
  db.exec("PRAGMA ignore_check_constraints = ON");
  db.prepare("UPDATE orders SET payment_state = 'refunded'").run();
  const res = await request(app).get(`/orders/${REF}`);
  assert.equal(res.status, 503);
  assert.ok(!res.text.includes("refunded"));
  hasHeaders(res);
});

test("The route is absent without a database", async () => {
  const app = createApp({ config: loadConfig({}) });
  assert.equal((await request(app).get(`/orders/${REF}`)).status, 404);
});
