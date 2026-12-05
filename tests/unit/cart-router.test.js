// GET /cart and POST /cart/view: body checks and headers.
const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { createApp } = require("../../src/app");
const { loadConfig } = require("../../src/config");
const { createCatalogRepository } = require("../../src/catalog/repository");
const { catalogDb } = require("./catalog-db");

const CSP = "script-src 'self'";
const nowS = () => Math.floor(Date.now() / 1000);
const cart = (...lines) => ({ v: 1, changed: nowS(), lines });

function setup(deps = {}) {
  const logged = [];
  const db = catalogDb([{ name: "Mug", priceMinor: 950, stock: 5 }]);
  const app = createApp({
    config: loadConfig({}),
    repository: createCatalogRepository(db),
    logger: { error: (...args) => logged.push(args) },
    ...deps,
  });
  return { app, db, logged };
}

const post = (app, body, type = "application/json") =>
  request(app).post("/cart/view").set("Content-Type", type).send(body);

// A JSON body of exactly `size` bytes.
function bodyOf(size) {
  const empty = JSON.stringify({ cart: cart([1, 1]), pad: "" });
  return empty.replace(
    '"pad":""',
    `"pad":"${"x".repeat(size - empty.length)}"`,
  );
}

const assertSafe = (response) => {
  assert.equal(response.headers["cache-control"], "no-store");
  assert.equal(response.headers["content-security-policy"], CSP);
  assert.equal(response.headers["set-cookie"], undefined);
};

test("TC-58 TC-59 TC-60 REQ-03: headers of the cart answers", async () => {
  const { app } = setup();
  for (const response of [
    await request(app).get("/cart"),
    await post(app, { cart: cart([1, 1]) }),
  ]) {
    assert.equal(response.status, 200);
    assert.match(response.headers["content-type"], /text\/html; charset=utf-8/);
    assertSafe(response);
  }
});

test("REQ-05: the page gives CART_TTL_DAYS to the script", async () => {
  const { app } = setup({ config: loadConfig({ CART_TTL_DAYS: "7" }) });
  const response = await request(app).get("/cart");
  assert.match(response.text, /data-ttl-days="7"/);
});

test("TC-57 REQ-03: a body of 4096 bytes passes", async () => {
  const response = await post(setup().app, bodyOf(4096));
  assert.equal(response.status, 200);
  assert.match(response.text, /data-cart/);
});

test("TC-57 TC-58 REQ-03: bad bodies are rejected with no detail", async () => {
  const { app } = setup();
  const cases = [
    [bodyOf(4097), "application/json", 413],
    ["{bad json", "application/json", 400],
    ["cart=1", "application/x-www-form-urlencoded", 415],
    ["{}", "text/plain", 415],
  ];
  for (const [body, type, status] of cases) {
    const response = await post(app, body, type);
    assert.equal(response.status, status, type);
    assert.doesNotMatch(response.text, /data-cart|JSON|at /);
    assertSafe(response);
  }
});

test("TC-39 REQ-11: price and total fields of the browser have no use", async () => {
  const body = {
    cart: { ...cart([1, 2]), total: "0.01 EUR", price: 1 },
    total: "0.01 EUR",
    stock: 99,
  };
  const response = await post(setup().app, body);
  assert.match(response.text, /Total: 19\.00 EUR/);
  assert.doesNotMatch(response.text, /0\.01/);
});

test("TC-41 REQ-12: an unexpected error gives a fixed page (TH-08)", async () => {
  const row = {
    id: 1,
    get name() {
      throw new Error("SQLITE_ERROR near SELECT");
    },
  };
  const { app, logged } = setup({
    cartSource: { findMany: async () => [row] },
  });
  const response = await post(app, { cart: cart([1, 1]) });
  assert.equal(response.status, 500);
  assert.match(response.text, /Something went wrong/);
  assert.doesNotMatch(response.text, /SELECT|SQLITE|\.js/);
  assert.equal(logged.length, 1);
  assertSafe(response);
});

test("TC-42 REQ-03: a cart view writes nothing (TH-09)", async () => {
  const { app, db } = setup();
  const before = db.prepare("SELECT total_changes()").pluck().get();
  await post(app, { cart: cart([1, 9]) });
  assert.equal(db.prepare("SELECT total_changes()").pluck().get(), before);
});

test("REQ-03: an app with no repository has no cart", async () => {
  const app = createApp({ config: loadConfig({}) });
  assert.equal((await request(app).get("/cart")).status, 404);
});
