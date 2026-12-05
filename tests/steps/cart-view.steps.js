// Show the cart on SQLite `:memory:`.
const assert = require("node:assert/strict");
const request = require("supertest");
const { Given, When, Then, Before } = require("@cucumber/cucumber");
const { createApp } = require("../../src/app");
const { loadConfig } = require("../../src/config");
const { createCatalogRepository } = require("../../src/catalog/repository");
const { addProduct } = require("../unit/catalog-db");

const DAY_S = 86400;
const nowS = () => Math.floor(Date.now() / 1000);

Before(function () {
  this.productIds = new Map();
  this.cart = { v: 1, changed: nowS() - 100, lines: [] };
  this.cartDeps = {};
  this.cartApp = () => cartApp(this);
});

const cartApp = (world) =>
  createApp({
    config: loadConfig({}),
    repository: createCatalogRepository(world.catalogData),
    logger: world.logger,
    ...world.cartDeps,
  });

async function viewCart(world) {
  world.response = await request(cartApp(world))
    .post("/cart/view")
    .send({ cart: world.cart });
}

const shows = (world, text) =>
  assert.ok(world.response.text.includes(text), world.response.text);

// The table row of one product.
function row(world, name) {
  const rows = world.response.text.match(/<tr[\s\S]*?<\/tr>/g) ?? [];
  const found = rows.find((text) => text.includes(`Quantity of ${name}<`));
  assert.ok(found, world.response.text);
  return found;
}

const update = (world, column, name, value) =>
  world.catalogData
    .prepare(`UPDATE products SET ${column} = ? WHERE id = ?`)
    .run(value, world.productIds.get(name));

Given(
  "the shop sells {string} at {float} EUR with stock {int}",
  function (name, price, stock) {
    const priceMinor = Math.round(price * 100);
    const id = addProduct(this.catalogData, { name, priceMinor, stock });
    this.productIds.set(name, id);
  },
);

Given("the stored cart is empty", function () {
  this.cart.lines = [];
});

Given("the stored cart has {int} {string}", function (quantity, name) {
  this.cart.lines.push([this.productIds.get(name), quantity]);
});

Given("the price of {string} is now {float} EUR", function (name, price) {
  update(this, "price_minor", name, Math.round(price * 100));
});

Given("the stock of {string} is now {int}", function (name, stock) {
  update(this, "stock", name, stock);
});

Given("the shop no longer sells {string}", function (name) {
  this.catalogData
    .prepare("DELETE FROM products WHERE id = ?")
    .run(this.productIds.get(name));
});

Given("the data source gives no answer", function () {
  this.cartDeps.cartSource = {
    findMany: async () => {
      throw new Error("no answer");
    },
  };
});

Given("the last cart change was {int} days ago", function (days) {
  this.cart.changed = nowS() - days * DAY_S;
});

Given("the shopper opens the cart", async function () {
  await viewCart(this);
});

Then(
  "the line {string} shows {string}, quantity {int} and {string}",
  function (name, unitPrice, quantity, lineTotal) {
    const line = row(this, name);
    for (const text of [unitPrice, `value="${quantity}"`, lineTotal]) {
      assert.ok(line.includes(text), line);
    }
  },
);

Then(
  "the line {string} has a flag, quantity {int} and the message {string}",
  function (name, quantity, message) {
    const line = row(this, name);
    assert.match(line, /class="flagged"/);
    for (const text of [`value="${quantity}"`, message]) {
      assert.ok(line.includes(text), line);
    }
  },
);

// A removed product has no name, so its line shows the product ID.
Then("the removed product line shows {string}", function (message) {
  const line = row(this, `Product ${this.productIds.get("Mug")}`);
  assert.ok(line.includes(message), line);
});

Then("the cart total is {string}", function (total) {
  assert.equal(this.response.status, 200);
  shows(this, `Total: ${total}`);
});

Then("the cart message is {string}", function (message) {
  assert.equal(this.response.status, 200);
  const status = this.response.text.match(/<p role="status">([^<]*)<\/p>/);
  assert.equal(status?.[1].trim(), message);
});

Then("the cart shows no totals", function () {
  assert.doesNotMatch(this.response.text, /EUR|Total:/);
});

Then("the answer has the stored cart in data-cart", function () {
  const [, value] = this.response.text.match(/data-cart="([^"]*)"/);
  assert.deepEqual(JSON.parse(value.replaceAll("&quot;", '"')), this.cart);
});

Then("the browser keeps its stored cart", function () {
  assert.doesNotMatch(this.response.text, /data-cart|data-clear/);
});

Then("the browser must clear its stored cart", function () {
  assert.match(this.response.text, /<main[^>]*data-clear/);
});

// public/cart.js comes in a later task. The step puts the answer in the page.
When(
  "a browser {int} pixels wide shows the cart",
  { timeout: 30000 },
  async function (width) {
    await this.openInBrowser(width, "/cart", cartApp(this));
    await this.page.evaluate(async (cart) => {
      const { document, DOMParser, fetch } = globalThis;
      const answer = await fetch("/cart/view", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cart }),
      });
      const parsed = new DOMParser().parseFromString(
        await answer.text(),
        "text/html",
      );
      document.querySelector("main").replaceWith(parsed.querySelector("main"));
    }, this.cart);
  },
);
