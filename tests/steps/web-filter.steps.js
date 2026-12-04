// The category filter of the product list web page.
const assert = require("node:assert/strict");
const { Given, When, Then } = require("@cucumber/cucumber");
const { addProduct } = require("../unit/catalog-db");

// The test data uses the name in lower case as the slug.
const filteredPath = (name) => `/products?category=${name.toLowerCase()}`;

const choice = (world, name) =>
  world.response.text.match(
    new RegExp(`<a href="/products\\?category=[^"]*"([^>]*)>${name}</a>`),
  );

Given(
  "the product {string} is in the categories {string} and {string}",
  function (name, first, second) {
    addProduct(this.catalogData, { name, categories: [first, second] });
  },
);

async function filter(name) {
  await this.openPage(filteredPath(name));
}

Given("the shopper filters the product list page by {string}", filter);

When(
  "a browser {int} pixels wide opens the product list page filtered by {string}",
  { timeout: 30000 },
  async function (width, name) {
    await this.openInBrowser(width, filteredPath(name));
  },
);

Then("the page lets the shopper choose the category {string}", function (name) {
  assert.ok(choice(this, name), this.response.text);
});

Then(
  "the page does not let the shopper choose the category {string}",
  function (name) {
    assert.equal(choice(this, name), null);
  },
);

Then("the page marks {string} as the chosen category", function (name) {
  assert.match(choice(this, name)[1], /aria-current="true"/);
});

Then(
  "the page shows the products {string} and {string} only",
  function (first, second) {
    const shown = [
      ...this.response.text.matchAll(/<h2>\s*<a [^>]*>([^<]*)<\/a>/g),
    ].map((match) => match[1]);
    assert.deepEqual(shown, [first, second]);
  },
);
