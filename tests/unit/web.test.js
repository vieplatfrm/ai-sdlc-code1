// HTTP rules of the web pages and the static files.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { createApp } = require("../../src/app");
const { loadConfig } = require("../../src/config");
const { createCatalogRepository } = require("../../src/catalog/repository");
const { catalogDb } = require("./catalog-db");

function setup(env = {}) {
  const db = catalogDb([{ name: "Blue mug" }]);
  const app = createApp({
    config: loadConfig(env),
    repository: createCatalogRepository(db),
  });
  return { db, client: request(app) };
}

test("TC-54: write methods on /products give 405 (TH-08)", async () => {
  const { client } = setup();
  for (const method of ["post", "put", "patch", "delete", "options"]) {
    const response = await client[method]("/products");
    assert.equal(response.status, 405, method);
    assert.equal(response.headers.allow, "GET, HEAD");
    assert.match(response.headers["content-type"], /charset=utf-8/i);
  }
});

test("TC-54, TC-56: HEAD gives 200 with HTML in utf-8 (TH-10)", async () => {
  const response = await setup().client.head("/products");
  assert.equal(response.status, 200);
  assert.equal(response.headers["content-type"], "text/html; charset=utf-8");
});

test("TC-34 REQ-17: the pages get Cache-Control, also on 404", async () => {
  const { client } = setup({ HTTP_MAX_AGE_S: "30" });
  for (const path of ["/products", "/products?page=9"]) {
    const response = await client.get(path);
    assert.equal(response.headers["cache-control"], "public, max-age=30");
  }
});

test("TC-12 REQ-05: a bad page value gives 404 (TH-01)", async () => {
  const { client } = setup();
  for (const query of ["page=0", "page=abc", "page=1&page=2"]) {
    const response = await client.get(`/products?${query}`);
    assert.equal(response.status, 404, query);
    assert.match(response.text, /Page not found/);
  }
});

test("TC-56: static files have charset utf-8 (TH-10)", async () => {
  const { client } = setup();
  for (const file of ["placeholder.svg", "styles.css"]) {
    const response = await client.get(`/static/${file}`);
    assert.equal(response.status, 200, file);
    assert.match(response.headers["content-type"], /charset=utf-8/i);
  }
});

test("TC-54, TC-56: the product page is read only, in utf-8 (TH-08)", async () => {
  const { client } = setup();
  for (const method of ["post", "put", "patch", "delete", "options"]) {
    const response = await client[method]("/products/1");
    assert.equal(response.status, 405, method);
    assert.equal(response.headers.allow, "GET, HEAD");
  }
  const head = await client.head("/products/1");
  assert.equal(head.status, 200);
  assert.equal(head.headers["content-type"], "text/html; charset=utf-8");
});

test("TC-34 REQ-17: the product page gets Cache-Control, also on 404", async () => {
  const { client } = setup({ HTTP_MAX_AGE_S: "30" });
  for (const path of ["/products/1", "/products/999"]) {
    const response = await client.get(path);
    assert.equal(response.headers["cache-control"], "public, max-age=30");
  }
});

test("TC-20 REQ-09: a bad product ID gives 404 (TH-01)", async () => {
  const { client } = setup();
  for (const id of ["abc", "0", "-1", "1.5", "1;DROP%20TABLE%20x"]) {
    const response = await client.get(`/products/${id}`);
    assert.equal(response.status, 404, id);
    assert.match(response.text, /Product not found/);
  }
});

test("TC-55 REQ-07: a repository error gives a generic 500 page (TH-07)", async () => {
  const app = createApp({
    config: loadConfig({}),
    logger: { error() {} },
    repository: {
      findProduct() {
        throw new Error("SELECT secret FROM products");
      },
    },
  });
  const response = await request(app).get("/products/1");
  assert.equal(response.status, 500);
  assert.match(response.text, /Something went wrong/);
  assert.doesNotMatch(response.text, /SELECT|secret/);
});

test("TC-28 REQ-15: a bad category value gives an empty list (TH-01)", async () => {
  const { client } = setup();
  const queries = [
    "category=Toys",
    "category=a%27b",
    "category=",
    `category=${"a".repeat(51)}`,
    "category=a&category=b",
    "category[x]=1",
    "category=%3Cscript%3E",
  ];
  for (const query of queries) {
    const response = await client.get(`/products?${query}`);
    assert.equal(response.status, 200, query);
    assert.match(response.text, /No products in this category/);
    assert.doesNotMatch(response.text, /<script/);
  }
});

test("REQ-13: a filtered page out of range gives 404", async () => {
  const { client } = setup();
  const response = await client.get("/products?category=toys&page=2");
  assert.equal(response.status, 404);
  assert.match(response.text, /Page not found/);
});
