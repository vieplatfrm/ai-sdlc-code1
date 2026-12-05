// The cart changes. The shared cart steps are in cart-view.steps.js.
const assert = require("node:assert/strict");
const request = require("supertest");
const { Given, When, Then } = require("@cucumber/cucumber");
const { addProduct } = require("../unit/catalog-db");

async function change(world, path, values = {}) {
  world.response = await request(world.cartApp())
    .post(`/cart/lines${path}`)
    .send({ cart: world.cart, ...values });
}

const add = (world, name, quantity) =>
  change(world, "", {
    productId: String(world.productIds.get(name)),
    quantity,
  });

// The lines that public/cart.js writes to the store.
function storedLines(world) {
  assert.equal(world.response.status, 200, world.response.text);
  const [, value] = world.response.text.match(/data-cart="([^"]*)"/);
  return JSON.parse(value.replaceAll("&quot;", '"')).lines;
}

Given("the stored cart has {int} other cart lines", function (count) {
  for (let i = 0; i < count; i += 1) {
    const id = addProduct(this.catalogData, { name: `Item ${i}`, stock: 1 });
    this.cart.lines.push([id, 1]);
  }
});

When("the shopper adds {string} with no quantity", async function (name) {
  await add(this, name);
});

// The quantity is text, as a form sends it.
When(
  "the shopper adds {string} with quantity {int}",
  async function (name, quantity) {
    await add(this, name, String(quantity));
  },
);

When(
  "the shopper sets the quantity of {string} to {string}",
  async function (name, quantity) {
    await change(this, `/${this.productIds.get(name)}`, { quantity });
  },
);

When("the shopper removes {string}", async function (name) {
  await change(this, `/${this.productIds.get(name)}/delete`);
});

Then(
  "the browser stores {string} with quantity {int}",
  function (name, quantity) {
    const id = this.productIds.get(name);
    const line = storedLines(this).find(([lineId]) => lineId === id);
    assert.deepEqual(line, [id, quantity]);
  },
);

Then(
  "the browser stores only {string} with quantity {int}",
  function (name, quantity) {
    const expected = [[this.productIds.get(name), quantity]];
    assert.deepEqual(storedLines(this), expected);
  },
);

// The reject message comes first. An empty cart adds its own message.
Then("the shopper sees {string} with status {int}", function (message, status) {
  assert.equal(this.response.status, status);
  const found = this.response.text.match(/<p role="status">([^<]*)<\/p>/);
  assert.ok(found?.[1].startsWith(message), this.response.text);
});
