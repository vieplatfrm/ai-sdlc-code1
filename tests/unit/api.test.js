// HTTP rules of the JSON API: methods, headers, cache and errors.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { createApp } = require("../../src/app");
const { loadConfig } = require("../../src/config");
const { createCatalogRepository } = require("../../src/catalog/repository");
const { catalogDb } = require("./catalog-db");

const ROUTES = ["/api/products", "/api/products/1", "/api/categories"];
const MUG = { name: "Blue mug", priceMinor: 950, categories: ["Kitchen"] };

function setup({ env = {}, repository, now } = {}) {
  const db = catalogDb([MUG]);
  const errors = [];
  const app = createApp({
    config: loadConfig(env),
    repository: repository || createCatalogRepository(db),
    logger: { error: (...args) => errors.push(args) },
    now,
  });
  return { db, errors, client: request(app) };
}

test("TC-54: write methods give 405 and change no data (TH-08)", async () => {
  const { db, client } = setup();
  for (const route of ROUTES) {
    for (const method of ["post", "put", "patch", "delete", "options"]) {
      const response = await client[method](route);
      assert.equal(response.status, 405, `${method} ${route}`);
      assert.equal(response.headers.allow, "GET, HEAD");
    }
  }
  const count = db.prepare("SELECT COUNT(*) FROM products").pluck().get();
  assert.equal(count, 1);
});

test("TC-54: a write with a bad body also gives 405", async () => {
  const { client } = setup();
  const response = await client
    .post("/api/products")
    .set("Content-Type", "application/json")
    .send("{bad json");
  assert.equal(response.status, 405);
});

test("TC-54, TC-56: HEAD gives 200 with charset utf-8 (TH-10)", async () => {
  const { client } = setup();
  for (const route of ROUTES) {
    const response = await client.head(route);
    assert.equal(response.status, 200, route);
    assert.match(response.headers["content-type"], /charset=utf-8/);
  }
});

test("TC-34, TC-56: each GET answer has Cache-Control and charset", async () => {
  const { client } = setup();
  for (const route of [
    ...ROUTES,
    "/api/products/999",
    "/api/products?page=9",
  ]) {
    const response = await client.get(route);
    assert.equal(response.headers["cache-control"], "public, max-age=60");
    assert.match(response.headers["content-type"], /charset=utf-8/);
  }
});

test("TC-34: max-age comes from HTTP_MAX_AGE_S", async () => {
  const { client } = setup({ env: { HTTP_MAX_AGE_S: "30" } });
  const response = await client.get("/api/products");
  assert.equal(response.headers["cache-control"], "public, max-age=30");
});

test("TC-52: a price change shows after the cache TTL", async () => {
  let nowMs = 0;
  const { db, client } = setup({ now: () => nowMs });
  const price = async () => (await client.get("/api/products/1")).body.price;
  assert.equal(await price(), "9.50 EUR");
  db.prepare("UPDATE products SET price_minor = 1200").run();
  nowMs = 59000;
  assert.equal(await price(), "9.50 EUR");
  nowMs = 60000;
  assert.equal(await price(), "12.00 EUR");
});

test("TC-55: a repository failure gives a generic 500 (TH-07)", async () => {
  const fail = () => {
    throw new Error("SQLITE_ERROR SELECT * FROM products");
  };
  const { errors, client } = setup({ repository: { findProduct: fail } });
  const response = await client.get("/api/products/1");
  assert.equal(response.status, 500);
  assert.doesNotMatch(response.text, /SQLITE|SELECT/);
  assert.equal(response.headers["cache-control"], undefined);
  assert.equal(errors.length, 1);
});

test("TC-12: a list of page values gives 404", async () => {
  const { client } = setup();
  const response = await client.get("/api/products?page=1&page=2");
  assert.equal(response.status, 404);
  assert.deepEqual(response.body, { message: "Page not found" });
});
