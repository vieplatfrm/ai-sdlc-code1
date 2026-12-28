// View an order on SQLite `:memory:` (PBI #57, T-05).
const assert = require("node:assert/strict");
const request = require("supertest");
const { Given, When, Then } = require("@cucumber/cucumber");
const { placeOrder } = require("../../src/checkout/orders");
const { deleteOlderThan } = require("../../src/checkout/orders");

const DELIVERY = {
  fullName: "Ann Lee",
  street: "1 Test Road",
  city: "Town",
  postalCode: "0",
  country: "Utopia",
};
const DAY_S = 86400;

const referenceOf = (world, text) => world.orderRefs?.get(text) ?? text;

function orderApp(world) {
  world.cartDeps.db = world.catalogData;
  return world.cartApp();
}

const snapshot = (world) =>
  JSON.stringify(
    ["orders", "order_lines", "products"].map((table) =>
      world.catalogData.prepare(`SELECT * FROM ${table}`).all(),
    ),
  );

Given("order {string} exists", function (name) {
  const placed = placeOrder(this.catalogData, {
    lines: [{ productId: this.productIds.get("Mug"), quantity: 2 }],
    delivery: DELIVERY,
    token: "AAAAAAAAAAAAAAAAAAAAAA",
    now: 1000,
  });
  this.orderRefs = new Map([[name, placed.reference]]);
});

Given(
  "the payment state of {string} changed to {string}",
  function (name, state) {
    this.catalogData
      .prepare("UPDATE orders SET payment_state = ? WHERE reference = ?")
      .run(state, referenceOf(this, name));
  },
);

Given("the cleanup of 30 days ran", function () {
  deleteOlderThan(this.catalogData, 1000 + 30 * DAY_S);
});

async function open(world, reference) {
  const answer = await request(orderApp(world)).get(`/orders/${reference}`);
  (world.orderAnswers ??= []).push(answer);
  world.orderAnswer = answer;
}

When("the shopper opens the order page of {string}", async function (name) {
  await open(this, referenceOf(this, name));
});

When(
  "the shopper opens the order page of {string} {int} times",
  async function (name, n) {
    this.before = snapshot(this);
    for (let i = 0; i < n; i += 1) await open(this, referenceOf(this, name));
  },
);

When(
  "the shopper opens the order page with the reference {string}",
  async function (reference) {
    await open(this, referenceOf(this, reference));
  },
);

Then("the order answer has the status {int}", function (status) {
  assert.equal(this.orderAnswer.status, status);
});

Then("the order page shows {string}", function (text) {
  assert.ok(this.orderAnswer.text.includes(text), this.orderAnswer.text);
});

Then(
  "the order answer has the header {string} with {string}",
  function (name, value) {
    assert.equal(this.orderAnswer.headers[name.toLowerCase()], value);
  },
);

Then(
  "both order answers have the same status, headers and body bytes",
  function () {
    const [a, b] = this.orderAnswers.slice(-2);
    const keep = ({ date, ...rest }) => rest; // eslint-disable-line no-unused-vars
    assert.equal(a.status, b.status);
    assert.deepEqual(keep(a.headers), keep(b.headers));
    assert.ok(Buffer.from(a.text).equals(Buffer.from(b.text)));
  },
);

Then(
  "the order, the payment state and the stock of {string} are the same as before",
  function (name) {
    assert.equal(name, "Mug");
    assert.equal(snapshot(this), this.before);
  },
);
