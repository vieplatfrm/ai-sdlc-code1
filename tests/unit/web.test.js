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
