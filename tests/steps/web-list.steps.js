// The product list and details web pages on SQLite `:memory:`.
const assert = require("node:assert/strict");
const request = require("supertest");
const { Given, When, Then, Before } = require("@cucumber/cucumber");
const { createApp } = require("../../src/app");
const { loadConfig } = require("../../src/config");
const { createCatalogRepository } = require("../../src/catalog/repository");
const { addProduct } = require("../unit/catalog-db");
const { numbered } = require("../unit/catalog-service");

function appFor(world) {
  return createApp({
    config: loadConfig({}),
    repository: createCatalogRepository(world.catalogData),
    logger: world.logger,
  });
}

async function open(world, path) {
  world.response = await request(appFor(world)).get(path);
}

// Other step files open pages through the world.
Before(function () {
  this.openPage = (path) => open(this, path);
});

const names = (world) =>
  [...world.response.text.matchAll(/<h2[^>]*>\s*<a [^>]*>([^<]*)<\/a>/g)].map(
    (match) => match[1],
  );

const shows = (world, text) =>
  assert.ok(world.response.text.includes(text), world.response.text);

Given(
  "the catalog has the products {string}, {string} and {string}",
  function (first, second, third) {
    for (const name of [first, second, third]) {
      addProduct(this.catalogData, { name });
    }
  },
);

Given("the product {string} has no image", function (name) {
  addProduct(this.catalogData, { name });
});

Given(
  "the shopper sees page {int} of the product list page",
  async function (page) {
    await open(this, `/products?page=${page}`);
    shows(this, `Page ${page} of `);
  },
);

When("the shopper opens the product list page", async function () {
  await open(this, "/products");
});

When(
  "the shopper opens page {int} of the product list page",
  async function (page) {
    await open(this, `/products?page=${page}`);
  },
);

When("the shopper follows the {string} link", async function (text) {
  const link = this.response.text.match(
    new RegExp(`<a href="([^"]*)"[^>]*>${text}</a>`),
  );
  assert.ok(link, `no "${text}" link`);
  await open(this, link[1].replaceAll("&amp;", "&"));
});

Then("the page shows {int} products", function (total) {
  assert.equal(names(this).length, total);
});

Then("the page shows {string}", function (text) {
  shows(this, text);
});

Then(
  "the page shows {string}, {string} and the image {string}",
  function (name, price, image) {
    assert.deepEqual(names(this), [name]);
    shows(this, price);
    shows(this, `<img src="${image}" alt="${name}"`);
  },
);

Then("the page has no script element", function () {
  assert.doesNotMatch(this.response.text, /<script/i);
});

Then(
  "the page shows the products in the order {string}, {string}, {string}",
  function (first, second, third) {
    assert.deepEqual(names(this), [first, second, third]);
  },
);

Then(
  "the page shows products {int} to {int} in the sort order",
  function (first, last) {
    const expected = numbered(last).slice(first - 1);
    assert.deepEqual(
      names(this),
      expected.map((product) => product.name),
    );
  },
);

Then("the page controls have an accessible label", function () {
  assert.match(this.response.text, /<nav aria-label="[^"]+"/);
});

Then("the page shows the placeholder image for {string}", function (name) {
  shows(this, `<img src="/static/placeholder.svg" alt="${name}"`);
});

Then("the placeholder image file loads", async function () {
  await open(this, "/static/placeholder.svg");
  assert.equal(this.response.status, 200);
  assert.equal(
    this.response.headers["content-type"],
    "image/svg+xml; charset=utf-8",
  );
});

const idOf = (world, name) =>
  world.catalogData
    .prepare("SELECT id FROM products WHERE name = ?")
    .pluck()
    .get(name);

When("the shopper opens the product page of {string}", async function (name) {
  await open(this, `/products/${idOf(this, name)}`);
});

When(
  "the shopper opens the product page with the ID {string}",
  async function (id) {
    await open(this, `/products/${id}`);
  },
);

Then(
  "the page shows the name, the price, the description and the image of {string}",
  function (name) {
    shows(this, `<h1>${name}</h1>`);
    shows(this, "9.50 EUR");
    shows(this, "A mug for tea.");
    shows(this, `<img src="/static/blue-mug.png" alt="${name}"`);
  },
);

Then(
  "the page shows the categories {string} and {string}",
  function (first, second) {
    shows(this, `<li>${first}</li>`);
    shows(this, `<li>${second}</li>`);
  },
);
