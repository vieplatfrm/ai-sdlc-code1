// GET /checkout and POST /checkout/view (PBI #55, T-06): REQ-01 to REQ-04, REQ-17.
const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { createApp } = require("../../src/app");
const { loadConfig } = require("../../src/config");
const { createCatalogRepository } = require("../../src/catalog/repository");
const { catalogDb } = require("./catalog-db");

const CSP = "script-src 'self'";

function setup() {
  const db = catalogDb([{ name: "Mug", priceMinor: 950, stock: 5 }]);
  const app = createApp({
    config: loadConfig({}),
    repository: createCatalogRepository(db),
    logger: { error() {} },
  });
  return { app, db };
}

const view = (app, body, type = "application/json") =>
  request(app).post("/checkout/view").set("Content-Type", type).send(body);

const safe = (response) => {
  assert.equal(response.headers["cache-control"], "no-store");
  assert.equal(response.headers["content-security-policy"], CSP);
  assert.equal(response.headers["access-control-allow-origin"], undefined);
};

test("TC-06 GET /checkout gives the page with safe headers", async () => {
  const { app } = setup();
  const response = await request(app).get("/checkout");
  assert.equal(response.status, 200);
  assert.match(response.text, /Enter made-up data only/);
  safe(response);
});

test("TC-03 POST /checkout/view shows all lines and the currency", async () => {
  const { app } = setup();
  const response = await view(app, { cart: [{ productId: 1, quantity: 2 }] });
  assert.equal(response.status, 200);
  for (const text of ["Mug", "9.50 EUR", "19.00 EUR", "Total: 19.00 EUR"]) {
    assert.ok(response.text.includes(text), text);
  }
  safe(response);
});

test("TC-04 an empty cart gives the message and no place action", async () => {
  const { app } = setup();
  for (const body of [{ cart: [] }, {}]) {
    const response = await view(app, body);
    assert.equal(response.status, 200);
    assert.ok(response.text.includes("Your cart is empty"));
    assert.doesNotMatch(response.text, /data-can-place/);
  }
});

test("the view needs no cookie and no auth header", async () => {
  const { app } = setup();
  const response = await view(app, { cart: [{ productId: 1, quantity: 1 }] });
  assert.equal(response.status, 200);
});

test("TC-15 a form content type gives 415 and a large body gives 413", async () => {
  const { app } = setup();
  const form = await view(app, "cart=1", "application/x-www-form-urlencoded");
  assert.equal(form.status, 415);
  const big = await view(app, JSON.stringify({ pad: "x".repeat(5000) }));
  assert.equal(big.status, 413);
});

test("TC-55 other methods give 405 and no CORS header", async () => {
  const { app } = setup();
  for (const [method, path, allow] of [
    ["post", "/checkout", "GET, HEAD"],
    ["put", "/checkout", "GET, HEAD"],
    ["delete", "/checkout", "GET, HEAD"],
    ["get", "/checkout/view", "POST"],
    ["put", "/checkout/view", "POST"],
    ["delete", "/checkout/view", "POST"],
  ]) {
    const response = await request(app)[method](path);
    assert.equal(response.status, 405, `${method} ${path}`);
    assert.equal(response.headers.allow, allow);
    assert.equal(response.headers["access-control-allow-origin"], undefined);
  }
});

test("a failing store gives a view with a message, not a stack", async () => {
  const db = catalogDb([{ name: "Mug", priceMinor: 950, stock: 5 }]);
  const repository = createCatalogRepository(db);
  const logged = [];
  const app = createApp({
    config: loadConfig({}),
    repository: {
      ...repository,
      findStock() {
        throw new Error("SQLITE_ERROR secret");
      },
    },
    logger: { error: (...args) => logged.push(args) },
  });
  const response = await view(app, { cart: [{ productId: 1, quantity: 1 }] });
  assert.equal(response.status, 200);
  assert.ok(response.text.includes("Prices and stock are not available"));
  assert.doesNotMatch(response.text, /SQLITE|secret/);
  assert.doesNotMatch(JSON.stringify(logged), /secret/);
});
