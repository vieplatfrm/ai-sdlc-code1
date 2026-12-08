// The thin page /foundation of the deployment base (PBI #62).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { createApp } = require("../../src/app");
const { loadConfig } = require("../../src/config");
const { createCatalogRepository } = require("../../src/catalog/repository");
const { catalogDb } = require("./catalog-db");

const SHOP_WORDS = /checkout|payment|order/i;

function bare() {
  return request(createApp({ config: loadConfig({}) }));
}

function withRepository() {
  const db = catalogDb([{ name: "Blue mug" }]);
  const repository = createCatalogRepository(db);
  return request(createApp({ config: loadConfig({}), repository }));
}

function productLinks(page) {
  return page.match(/href="\/products"/g) || [];
}

// The visible text: the HTML with no tags.
function visibleText(page) {
  return page.replace(/<[^>]*>/g, " ");
}

test("TC-30 REQ-16: GET /foundation gives the thin page", async () => {
  const response = await bare().get("/foundation");
  assert.equal(response.status, 200);
  assert.equal(response.headers["content-type"], "text/html; charset=utf-8");
  assert.match(visibleText(response.text), /ShopLite/);
  assert.equal(productLinks(response.text).length, 1);
  assert.match(response.text, /<meta name="viewport"/);
});

test("TC-31 REQ-16: write methods on /foundation give 405", async () => {
  const client = bare();
  for (const method of ["post", "put", "delete"]) {
    const response = await client[method]("/foundation");
    assert.equal(response.status, 405, method);
    assert.equal(response.headers.allow, "GET, HEAD");
  }
});

test("TC-32 REQ-16: the page loads with and without a repository", async () => {
  for (const client of [bare(), withRepository()]) {
    const response = await client.get("/foundation");
    assert.equal(response.status, 200);
  }
});

test("TC-33 REQ-17: the page has 0 shop elements", async () => {
  const { text } = await bare().get("/foundation");
  assert.doesNotMatch(visibleText(text), SHOP_WORDS);
  for (const [, value] of text.matchAll(/(?:href|action)="([^"]*)"/g)) {
    assert.doesNotMatch(value, SHOP_WORDS, value);
  }
  assert.doesNotMatch(text, /<form/i);
  assert.doesNotMatch(text, /<script/i);
});
