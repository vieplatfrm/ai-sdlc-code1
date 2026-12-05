// The 3 change routes: status codes, body checks, headers and read only.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const request = require("supertest");
const { createApp } = require("../../src/app");
const { loadConfig } = require("../../src/config");
const { createCatalogRepository } = require("../../src/catalog/repository");
const source = require("../../src/cart/source");
const { openDatabase } = require("../../src/db/open");
const { addProduct, catalogDb } = require("./catalog-db");

const MUG = { name: "Mug", priceMinor: 950, stock: 5 };
const nowS = () => Math.floor(Date.now() / 1000);
const cart = (...lines) => ({ v: 1, changed: nowS() - 100, lines });

// Each change route with a request that succeeds on a cart of 2 "Mug".
const ROUTES = [
  ["/cart/lines", { productId: "1", quantity: "1" }],
  ["/cart/lines/1", { quantity: "3" }],
  ["/cart/lines/1/delete", {}],
];

function setup(deps = {}) {
  const db = catalogDb([MUG]);
  const repository = createCatalogRepository(db);
  const app = createApp({
    config: loadConfig({}),
    repository,
    logger: { error: () => {} },
    ...deps,
  });
  return { app, db, repository };
}

const post = (app, url, body, type = "application/json") =>
  request(app).post(url).set("Content-Type", type).send(body);

const stored = (response) => {
  const found = response.text.match(/data-cart="([^"]*)"/);
  return found && JSON.parse(found[1].replaceAll("&quot;", '"')).lines;
};

function assertSafe(response) {
  assert.equal(response.headers["cache-control"], "no-store");
  assert.equal(
    response.headers["content-security-policy"],
    "script-src 'self'",
  );
  assert.equal(response.headers["set-cookie"], undefined);
}

test("TC-58 TC-60 REQ-01: each change route gives the new cart", async () => {
  const expected = [[[1, 3]], [[1, 3]], []];
  for (const [i, [url, values]] of ROUTES.entries()) {
    const body = { cart: cart([1, 2]), ...values };
    const response = await post(setup().app, url, body);
    assert.equal(response.status, 200, url);
    assert.deepEqual(stored(response), expected[i], url);
    assertSafe(response);
  }
});

test("REQ-08 REQ-14: a reject has its status and no data-cart", async () => {
  const full = Array.from({ length: 50 }, (_, i) => [i + 10, 1]);
  const cases = [
    ["/cart/lines", { productId: "1", quantity: "0" }, 400],
    ["/cart/lines/1", { quantity: "1.5" }, 400],
    ["/cart/lines", { productId: "99" }, 404],
    ["/cart/lines/99", { quantity: "1" }, 404],
    ["/cart/lines", { productId: "1", quantity: "4" }, 409],
    ["/cart/lines/1", { quantity: "6" }, 409],
    ["/cart/lines", { cart: cart(...full), productId: "1" }, 409],
  ];
  for (const [url, values, status] of cases) {
    const body = { cart: cart([1, 2]), ...values };
    const response = await post(setup().app, url, body);
    assert.equal(response.status, status, `${url} ${JSON.stringify(values)}`);
    assert.doesNotMatch(response.text, /data-cart|data-clear/);
    assertSafe(response);
  }
});

test("REQ-19: a source failure gives 503, but a removal works", async () => {
  const cartSource = {
    findMany: async () => {
      throw new Error("SQLITE_BUSY");
    },
  };
  const { app } = setup({ cartSource });
  for (const [url, values] of ROUTES.slice(0, 2)) {
    const response = await post(app, url, { cart: cart([1, 2]), ...values });
    assert.equal(response.status, 503, url);
    assert.match(response.text, /Cart not changed\. Try again/);
    assert.doesNotMatch(response.text, /data-cart|SQLITE/);
    assertSafe(response);
  }
  const body = { cart: cart([1, 2]) };
  const removed = await post(app, "/cart/lines/1/delete", body);
  assert.equal(removed.status, 200);
  assert.deepEqual(stored(removed), []);
});

// A JSON body of exactly `size` bytes.
function bodyOf(size, values) {
  const body = { cart: cart([1, 2]), ...values, pad: "" };
  body.pad = "x".repeat(size - JSON.stringify(body).length);
  return JSON.stringify(body);
}

test("TC-57 REQ-01: each change route checks the body (TH-01)", async () => {
  for (const [url, values] of ROUTES) {
    const { app } = setup();
    const passed = await post(app, url, bodyOf(4096, values));
    assert.equal(passed.status, 200, url);
    for (const [body, type, status] of [
      [bodyOf(4097, values), "application/json", 413],
      ["{bad json", "application/json", 400],
      ["quantity=1", "application/x-www-form-urlencoded", 415],
    ]) {
      const response = await post(app, url, body, type);
      assert.equal(response.status, status, `${url} ${type}`);
      assert.doesNotMatch(response.text, /data-cart|JSON|at /);
      assertSafe(response);
    }
  }
});

test("TC-42 REQ-14: the routes use only read queries (TH-09)", async () => {
  const { db, repository } = setup();
  const calls = new Set();
  const spy = new Proxy(repository, {
    get(target, name) {
      return (...args) => {
        calls.add(name);
        return target[name](...args);
      };
    },
  });
  const { app } = setup({ repository: spy });
  const changes = () => db.prepare("SELECT total_changes()").pluck().get();
  const before = changes();
  for (const [url, values] of [...ROUTES, ["/cart/view", {}]]) {
    const response = await post(app, url, { cart: cart([1, 2]), ...values });
    assert.equal(response.status, 200, url);
  }
  assert.deepEqual([...calls], ["findStock"]);
  assert.equal(changes(), before);
});

test("TC-61 REQ-07: new stock applies on the next request", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shoplite-cart-"));
  const file = path.join(dir, "catalog.db");
  const operator = openDatabase(file);
  t.after(() => {
    operator.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  addProduct(operator, MUG);
  const cartSource = source.createProductSource({
    findStock: source.createSqliteLookup(file, { timeoutMs: 3000 }),
    timeoutMs: 3000,
  });
  const { app } = setup({ cartSource });
  const set = () =>
    post(app, "/cart/lines/1", { cart: cart([1, 2]), quantity: "8" });
  assert.equal((await set()).status, 409);
  operator.prepare("UPDATE products SET stock = 8").run();
  assert.deepEqual(stored(await set()), [[1, 8]]);
});
