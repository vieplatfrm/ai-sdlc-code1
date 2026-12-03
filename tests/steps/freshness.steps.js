// The views are service calls. The catalog has no routes yet.
const assert = require("node:assert/strict");
const { Given, When, Then } = require("@cucumber/cucumber");
const { loadConfig } = require("../../src/config");
const {
  createCache,
  createCachedRepository,
} = require("../../src/catalog/cache");
const { createCatalogRepository } = require("../../src/catalog/repository");
const { createCatalogService } = require("../../src/catalog/service");
const { catalogDb } = require("../unit/catalog-db");

const list = (service) => service.listProducts().products;
const filtered = (service, name) =>
  service.listProducts({ category: name.toLowerCase() }).products;
// The one test product has the id 1.
const details = (service) => [service.getProduct("1").product];

Given(
  "the product {string} has the category {string} and the price {float} EUR",
  function (name, category, price) {
    const config = loadConfig({});
    this.nowMs = 0;
    this.db = catalogDb([
      { name, categories: [category], priceMinor: Math.round(price * 100) },
    ]);
    const cache = createCache({
      ttlS: config.cacheTtlS,
      now: () => this.nowMs,
    });
    const repository = createCachedRepository(
      createCatalogRepository(this.db),
      cache,
    );
    this.catalog = createCatalogService({
      repository,
      pageSize: config.pageSize,
    });
  },
);

Given("the price of {string} changes to {float} EUR", function (name, price) {
  // Fill the cache first, so that old data is there to expire.
  list(this.catalog);
  filtered(this.catalog, "Kitchen");
  details(this.catalog);
  this.db
    .prepare("UPDATE products SET price_minor = ? WHERE name = ?")
    .run(Math.round(price * 100), name);
});

function openLater(world, view) {
  world.nowMs += 5 * 60 * 1000;
  world.shown = view(world.catalog);
}

When(
  "the shopper opens the product list 5 minutes after the change",
  function () {
    openLater(this, list);
  },
);

When(
  "the shopper opens the product list filtered by {string} 5 minutes after the change",
  function (category) {
    openLater(this, (service) => filtered(service, category));
  },
);

When(
  "the shopper opens the product details of {string} 5 minutes after the change",
  // The one test product is the one that the step names.
  // eslint-disable-next-line no-unused-vars
  function (name) {
    openLater(this, details);
  },
);

Then(
  "the shopper sees the price {string} for {string}",
  function (price, name) {
    const product = this.shown.find((item) => item.name === name);
    assert.equal(product.price, price);
  },
);
