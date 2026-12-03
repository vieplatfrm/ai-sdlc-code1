// The JSON API on SQLite `:memory:`. Each scenario sets its own products.
const assert = require("node:assert/strict");
const request = require("supertest");
const { Given, When, Then, Before } = require("@cucumber/cucumber");
const { createApp } = require("../../src/app");
const { loadConfig } = require("../../src/config");
const { createCatalogRepository } = require("../../src/catalog/repository");
const { catalogDb, addProduct, addCategory } = require("../unit/catalog-db");
const { numbered } = require("../unit/catalog-service");

Before(function () {
  this.catalogData = catalogDb();
});

function add(world, product) {
  return addProduct(world.catalogData, product);
}

async function get(world, path, query = {}) {
  const app = createApp({
    config: loadConfig({}),
    repository: createCatalogRepository(world.catalogData),
    logger: world.logger,
  });
  world.response = await request(app).get(path).query(query);
}

const names = (world) => world.response.body.products.map((item) => item.name);

Given("the catalog has {int} products", function (total) {
  for (const product of numbered(total)) add(this, product);
});

Given(
  "the catalog has the product {string} with the price {float} EUR and an image",
  function (name, price) {
    add(this, {
      name,
      priceMinor: Math.round(price * 100),
      imagePath: "/static/blue-mug.png",
    });
  },
);

Given(
  "the product {string} has a price, a description, an image and the categories {string} and {string}",
  function (name, first, second) {
    this.productId = add(this, {
      name,
      description: "A mug for tea.",
      priceMinor: 950,
      imagePath: "/static/blue-mug.png",
      categories: [first, second],
    });
  },
);

Given("the catalog has no product with the ID {string}", function (id) {
  const row = this.catalogData
    .prepare("SELECT 1 FROM products WHERE id = ?")
    .get(id);
  assert.equal(row, undefined);
});

Given("the category {string} has {int} products", function (category, total) {
  addCategory(this.catalogData, category);
  for (const product of numbered(total, { categories: [category] })) {
    add(this, product);
  }
});

Given(
  "the products {string} and {string} have the category {string}",
  function (first, second, category) {
    add(this, { name: first, categories: [category] });
    add(this, { name: second, categories: [category] });
  },
);

Given(
  "the product {string} has the category {string}",
  function (name, category) {
    add(this, { name, categories: [category] });
  },
);

Given("the catalog has no category {string}", function (name) {
  const row = this.catalogData
    .prepare("SELECT 1 FROM categories WHERE name = ?")
    .get(name);
  assert.equal(row, undefined);
});

Given("the shopper sees page {int} of the product list", async function (page) {
  await get(this, "/api/products", { page });
  assert.equal(this.response.body.page, page);
});

When("the shopper opens the product list", async function () {
  await get(this, "/api/products");
});

When("the shopper opens page {int} of the product list", async function (page) {
  await get(this, "/api/products", { page });
});

When("the shopper goes to the next page", async function () {
  await get(this, "/api/products", { page: this.response.body.page + 1 });
});

When("the shopper opens the product {string}", async function (name) {
  assert.equal(name, "Blue mug");
  await get(this, `/api/products/${this.productId}`);
});

When("the shopper opens the product with the ID {string}", async function (id) {
  await get(this, `/api/products/${id}`);
});

When("the shopper opens the category list", async function () {
  await get(this, "/api/categories");
});

When("the shopper filters the list by {string}", async function (name) {
  await get(this, "/api/products", { category: name.toLowerCase() });
});

Then("the shopper sees {int} products", function (total) {
  assert.equal(this.response.body.products.length, total);
});

Then("the shopper sees page {int} of {int}", function (page, pages) {
  assert.equal(this.response.body.page, page);
  assert.equal(this.response.body.totalPages, pages);
});

Then(
  "the shopper sees {string}, {string} and the image of {string}",
  function (name, price, imageOf) {
    assert.equal(imageOf, name);
    const [item] = this.response.body.products;
    assert.deepEqual(item, {
      id: item.id,
      name,
      price,
      image: "/static/blue-mug.png",
    });
  },
);

Then(
  "the shopper sees products {int} to {int} in the sort order",
  function (first, last) {
    const expected = numbered(last).slice(first - 1);
    assert.deepEqual(
      names(this),
      expected.map((product) => product.name),
    );
  },
);

Then("the shopper sees the message {string}", function (message) {
  assert.equal(this.response.body.message, message);
});

Then(
  "the shopper sees the name, the price, the description and the image of {string}",
  function (name) {
    const { id, categories, ...shown } = this.response.body;
    assert.equal(id, this.productId);
    assert.equal(categories.length, 2);
    assert.deepEqual(shown, {
      name,
      price: "9.50 EUR",
      description: "A mug for tea.",
      image: "/static/blue-mug.png",
    });
  },
);

Then(
  "the shopper sees the categories {string} and {string}",
  function (first, second) {
    assert.deepEqual(
      [...this.response.body.categories].sort(),
      [first, second].sort(),
    );
  },
);

const choices = (world) =>
  world.response.body.categories.map((category) => category.name);

Then("the shopper can choose the category {string}", function (name) {
  assert.ok(choices(this).includes(name));
});

Then("the shopper cannot choose the category {string}", function (name) {
  assert.ok(!choices(this).includes(name));
});

Then("the shopper sees {string} and {string}", function (first, second) {
  assert.deepEqual(names(this), [first, second]);
});

Then("the shopper does not see {string}", function (name) {
  assert.ok(!names(this).includes(name));
});

Then("the shopper sees an empty list", function () {
  assert.deepEqual(this.response.body.products, []);
});
