// POST /checkout/orders (PBI #55, T-07): REQ-05 to REQ-09, REQ-11 to REQ-15, REQ-17.
const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { createApp } = require("../../src/app");
const { loadConfig } = require("../../src/config");
const { createCatalogRepository } = require("../../src/catalog/repository");
const { catalogDb } = require("./catalog-db");

const TOKEN = "AAAAAAAAAAAAAAAAAAAAAA";
const DELIVERY = {
  fullName: "Ann Lee",
  street: "1 Road",
  city: "Town",
  postalCode: "0",
  country: "Utopia",
};

function setup(products = [{ name: "Mug", priceMinor: 950, stock: 5 }]) {
  const db = catalogDb(products);
  const logged = [];
  const logger = {
    error: (...args) => logged.push(args),
    info: (...args) => logged.push(args),
  };
  const app = createApp({
    config: loadConfig({}),
    repository: createCatalogRepository(db),
    db,
    logger,
  });
  return { app, db, logged };
}

const body = (extra = {}) => ({
  cart: [{ productId: 1, quantity: 2 }],
  delivery: DELIVERY,
  token: TOKEN,
  ...extra,
});

const place = (app, data, type = "application/json") =>
  request(app).post("/checkout/orders").set("Content-Type", type).send(data);

const count = (db, table = "orders") =>
  db.prepare(`SELECT COUNT(*) FROM ${table}`).pluck().get();
const stock = (db) =>
  db.prepare("SELECT stock FROM products WHERE id = 1").pluck().get();

test("TC-16 TC-37 a valid order gives a confirmation with the reference", async () => {
  const { app, db } = setup();
  const response = await place(app, body({ seenTotal: 1900 }));
  assert.equal(response.status, 200);
  const order = db.prepare("SELECT * FROM orders").get();
  assert.ok(response.text.includes(order.reference));
  assert.ok(response.text.includes("19.00 EUR"));
  assert.equal(order.total_minor, 1900);
  assert.equal(order.payment_state, "unpaid");
  assert.equal(order.full_name, "Ann Lee");
  const line = db.prepare("SELECT * FROM order_lines").get();
  assert.deepEqual(
    [line.name, line.unit_minor, line.quantity],
    ["Mug", 950, 2],
  );
  assert.equal(response.headers["cache-control"], "no-store");
});

test("TC-22 the stock goes down by the quantity", async () => {
  const { app, db } = setup();
  await place(app, body());
  assert.equal(stock(db), 3);
});

test("TC-18 a client price and total are ignored", async () => {
  const { app, db } = setup();
  const cart = [{ productId: 1, quantity: 2, price: 1, priceMinor: 1 }];
  const response = await place(app, body({ cart }));
  assert.equal(response.status, 200);
  assert.equal(
    db.prepare("SELECT total_minor FROM orders").pluck().get(),
    1900,
  );
});

test("TC-14 an invalid field gives 400 with its error and the other values", async () => {
  const { app, db } = setup();
  const delivery = { ...DELIVERY, city: "   " };
  const response = await place(app, body({ delivery }));
  assert.equal(response.status, 400);
  assert.deepEqual(Object.keys(response.body.errors), ["city"]);
  assert.equal(response.body.values.fullName, "Ann Lee");
  assert.equal(count(db), 0);
  assert.equal(stock(db), 5);
});

test("TC-15 wrong types and extra fields give 400 with no order", async () => {
  const { app, db } = setup();
  for (const bad of [
    body({ extra: 1 }),
    body({ cart: "x" }),
    body({ cart: [{ productId: "1", quantity: 2 }] }),
    body({ token: 5 }),
    body({ token: "short" }),
    body({ seenTotal: "1900" }),
    body({ delivery: { ...DELIVERY, extra: "x" } }),
    body({ delivery: "Ann" }),
    [],
  ]) {
    const response = await place(app, bad);
    assert.equal(response.status, 400, JSON.stringify(bad));
  }
  assert.equal(count(db), 0);
});

test("TC-15 a body above 4 kB gives 413 and no order", async () => {
  const { app, db } = setup();
  const response = await place(app, body({ pad: "x".repeat(5000) }));
  assert.equal(response.status, 413);
  assert.equal(count(db), 0);
});

test("TC-05 an empty cart gives 409 and no order", async () => {
  const { app, db } = setup();
  const response = await place(app, body({ cart: [] }));
  assert.equal(response.status, 409);
  assert.ok(response.text.includes("Your cart is empty"));
  assert.equal(count(db), 0);
});

test("TC-25 a quantity above stock gives 409 and no change", async () => {
  const { app, db } = setup([{ name: "Mug", priceMinor: 950, stock: 3 }]);
  const response = await place(
    app,
    body({ cart: [{ productId: 1, quantity: 4 }] }),
  );
  assert.equal(response.status, 409);
  assert.ok(response.text.includes("Only 3 available"));
  assert.equal(count(db), 0);
  assert.equal(stock(db), 3);
});

test("TC-27 two lines with one too large change nothing", async () => {
  const { app, db } = setup([
    { name: "Mug", priceMinor: 950, stock: 5 },
    { name: "Plate", priceMinor: 400, stock: 1 },
  ]);
  const cart = [
    { productId: 1, quantity: 1 },
    { productId: 2, quantity: 2 },
  ];
  const response = await place(app, body({ cart }));
  assert.equal(response.status, 409);
  assert.equal(count(db), 0);
  assert.equal(stock(db), 5);
});

test("TC-31 a removed product gives 409 and no order", async () => {
  const { app, db } = setup();
  const cart = [{ productId: 99, quantity: 1 }];
  const response = await place(app, body({ cart }));
  assert.equal(response.status, 409);
  assert.ok(response.text.includes("Product not available"));
  assert.equal(count(db), 0);
});

test("TC-33 a changed price gives 409 with the new total", async () => {
  const { app, db } = setup();
  db.prepare("UPDATE products SET price_minor = 1000").run();
  const response = await place(app, body({ seenTotal: 1900 }));
  assert.equal(response.status, 409);
  assert.ok(response.text.includes("Prices changed. Review your cart"));
  assert.ok(response.text.includes("20.00 EUR"));
  assert.equal(count(db), 0);
  assert.equal(stock(db), 5);
});

test("TC-35 the same token twice gives one order and the same reference", async () => {
  const { app, db } = setup();
  const first = await place(app, body());
  const second = await place(app, body());
  assert.equal(second.status, 200);
  const { reference } = db.prepare("SELECT reference FROM orders").get();
  assert.ok(first.text.includes(reference));
  assert.ok(second.text.includes(reference));
  assert.equal(count(db), 1);
  assert.equal(stock(db), 3);
});

test("TC-36 different tokens give two orders", async () => {
  const { app, db } = setup();
  await place(app, body());
  await place(app, body({ token: "BBBBBBBBBBBBBBBBBBBBBB" }));
  assert.equal(count(db), 2);
});

test("TC-39 TC-54 a failing store gives a generic 503 and a rollback", async () => {
  const { app, db, logged } = setup();
  db.exec(`CREATE TRIGGER fail BEFORE INSERT ON order_lines
    BEGIN SELECT RAISE(ABORT, 'secret boom'); END`);
  const response = await place(app, body());
  assert.equal(response.status, 503);
  assert.ok(response.text.includes("Order not placed. Try again"));
  assert.doesNotMatch(response.text, /secret|SQLITE|at /);
  assert.equal(count(db), 0);
  assert.equal(stock(db), 5);
  assert.doesNotMatch(JSON.stringify(logged), /secret boom|Ann Lee|Road/);
});

test("TC-54 TH-10 a placed order logs its internal id and no details", async () => {
  const { app, db, logged } = setup();
  await place(app, body());
  const text = JSON.stringify(logged);
  assert.match(text, /Order placed/);
  assert.match(text, /"orderId":1/);
  assert.ok(db.prepare("SELECT 1 FROM orders").get());
  assert.doesNotMatch(text, /Ann Lee|Road|Town|Utopia/);
});

test("TC-53 a script in a product name is escaped in the confirmation", async () => {
  const { app } = setup([
    { name: "<script>alert(1)</script>", priceMinor: 100, stock: 5 },
  ]);
  const response = await place(
    app,
    body({ cart: [{ productId: 1, quantity: 9 }] }),
  );
  assert.equal(response.status, 409);
  assert.doesNotMatch(response.text, /<script>alert/);
  assert.equal(
    response.headers["content-security-policy"],
    "script-src 'self'",
  );
});

test("TC-52 SQL text in a field is stored as text", async () => {
  const { app, db } = setup();
  const city = "x'); DROP TABLE orders;--";
  const response = await place(app, body({ delivery: { ...DELIVERY, city } }));
  assert.equal(response.status, 200);
  assert.equal(db.prepare("SELECT city FROM orders").pluck().get(), city);
});

test("TC-48 the route needs no cookie and no auth header", async () => {
  const { app } = setup();
  const response = await place(app, body());
  assert.equal(response.status, 200);
});

test("TC-55 a form content type gives 415 and other methods give 405", async () => {
  const { app, db } = setup();
  const form = await place(app, "token=1", "application/x-www-form-urlencoded");
  assert.equal(form.status, 415);
  assert.equal(count(db), 0);
  for (const method of ["get", "put", "delete", "patch"]) {
    const response = await request(app)[method]("/checkout/orders");
    assert.equal(response.status, 405, method);
    assert.equal(response.headers.allow, "POST");
    assert.equal(response.headers["access-control-allow-origin"], undefined);
  }
});
