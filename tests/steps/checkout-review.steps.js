// The checkout review page on SQLite `:memory:` (PBI #55, T-06).
const assert = require("node:assert/strict");
const request = require("supertest");
const { Given, When, Then } = require("@cucumber/cucumber");

const lines = (world) => (world.checkoutLines ??= []);

Given("an empty cart", function () {
  this.checkoutLines = [];
});

Given("a cart with {int} {string}", function (quantity, name) {
  lines(this).push({ productId: this.productIds.get(name), quantity });
});

When("the shopper opens the checkout page", async function () {
  const app = this.cartApp();
  this.shell = await request(app).get("/checkout");
  this.response = await request(app)
    .post("/checkout/view")
    .send({ cart: lines(this) });
});

Then(
  "the page shows {string}, {string}, quantity {int}, line total {string}, cart total {string}",
  function (name, unitPrice, quantity, lineTotal, total) {
    assert.equal(this.response.status, 200);
    const row = this.response.text
      .match(/<tr[\s\S]*?<\/tr>/g)
      ?.find((text) => text.includes(name));
    assert.ok(row, this.response.text);
    for (const text of [unitPrice, `>${quantity}<`, lineTotal]) {
      assert.ok(row.includes(text), row);
    }
    assert.ok(this.response.text.includes(`Total: ${total}`));
  },
);

Then("the shop shows {string}", function (message) {
  const status = this.response.text.match(/<p role="status">([^<]*)<\/p>/);
  assert.equal(status?.[1].trim(), message);
});

Then("the shopper cannot place an order", function () {
  assert.doesNotMatch(this.response.text, /data-can-place|<form/);
});

Then("the page shows {string} above the delivery form", function (notice) {
  const text = this.shell.text;
  assert.ok(text.includes(notice), text);
  assert.ok(text.indexOf(notice) < text.indexOf("<form"));
});

const FIELDS = {
  "full name": "fullName",
  street: "street",
  city: "city",
  "postal code": "postalCode",
  country: "country",
};

Then(
  "the form asks for full name, street, city, postal code and country",
  function () {
    for (const name of Object.values(FIELDS)) {
      assert.match(this.shell.text, new RegExp(`<input[^>]*name="${name}"`));
    }
  },
);

Then("each field is required", function () {
  const inputs = this.shell.text.match(/<input[^>]*name="[^"]*"[^>]*>/g);
  assert.equal(inputs.length, 5);
  for (const input of inputs) assert.match(input, /\brequired\b/);
});
