// Place order on SQLite `:memory:` (PBI #55, T-07).
const assert = require("node:assert/strict");
const request = require("supertest");
const { Given, When, Then, Before } = require("@cucumber/cucumber");

const FIELDS = ["fullName", "street", "city", "postalCode", "country"];
const tokenOf = (n) => String(n).padStart(22, "A");

Before(function () {
  this.delivery = {
    fullName: "Ann Lee",
    street: "1 Road",
    city: "Town",
    postalCode: "0",
    country: "Utopia",
  };
  this.seenTotal = undefined;
  this.answers = [];
});

const lines = (world) => (world.checkoutLines ??= []);

function post(world, token) {
  world.cartDeps.db = world.catalogData;
  world.placeApp ??= world.cartApp();
  return request(world.placeApp)
    .post("/checkout/orders")
    .send({
      cart: lines(world),
      delivery: world.delivery,
      token,
      seenTotal: world.seenTotal,
    });
}

const count = (world, sql = "SELECT COUNT(*) FROM orders") =>
  world.catalogData.prepare(sql).pluck().get();

Given("the delivery field {string} holds {int} spaces", function (f, n) {
  this.delivery[f] = " ".repeat(n);
});

Given("the delivery field {string} holds {int} characters", function (f, n) {
  this.delivery[f] = "x".repeat(n);
});

Given("the delivery field {string} holds an empty text", function (field) {
  this.delivery[field] = "";
});

Given("the shopper saw the total {int}", function (total) {
  this.seenTotal = total;
});

Given("the data store fails during placement", function () {
  this.catalogData.exec(`CREATE TRIGGER fail BEFORE INSERT ON order_lines
    BEGIN SELECT RAISE(ABORT, 'boom'); END`);
});

When("the shopper places the order", async function () {
  this.answers = [await post(this, tokenOf(1))];
});

When(
  "the shopper places the order {int} times with the same token",
  async function (n) {
    for (let i = 0; i < n; i += 1)
      this.answers.push(await post(this, tokenOf(1)));
  },
);

When(
  "two shoppers place the order at the same time with different tokens",
  async function () {
    this.answers = await Promise.all([
      post(this, tokenOf(1)),
      post(this, tokenOf(2)),
    ]);
  },
);

Then("the shop creates no order", function () {
  assert.equal(count(this), 0);
});

Then("the shop creates {int} order", function (n) {
  assert.equal(count(this), n);
});

Then(
  "the shop creates no order and shows an error at {string}",
  function (field) {
    assert.equal(count(this), 0);
    const [answer] = this.answers;
    assert.equal(answer.status, 400);
    assert.ok(answer.body.errors[field], JSON.stringify(answer.body));
  },
);

Then("the other fields keep their values", function () {
  const { values, errors } = this.answers[0].body;
  for (const field of FIELDS.filter((name) => !errors[name])) {
    assert.equal(values[field], this.delivery[field]);
  }
});

Then("the shop creates 1 order with the delivery details", function () {
  const order = this.catalogData.prepare("SELECT * FROM orders").get();
  assert.equal(order.full_name, "Ann Lee");
  assert.equal(order.country, "Utopia");
});

Then(
  "the order has {string}, unit price {int}, quantity {int} and total {int}",
  function (name, unit, quantity, total) {
    const line = this.catalogData.prepare("SELECT * FROM order_lines").get();
    assert.deepEqual(
      [line.name, line.unit_minor, line.quantity],
      [name, unit, quantity],
    );
    assert.equal(count(this, "SELECT total_minor FROM orders"), total);
  },
);

Then("the payment state of the order is {string}", function (state) {
  assert.equal(count(this, "SELECT payment_state FROM orders"), state);
});

Then("the stock of {string} is {int}", function (name, stock) {
  const sql = `SELECT stock FROM products WHERE id = ${this.productIds.get(name)}`;
  assert.equal(count(this, sql), stock);
});

Then("the answer shows {string}", function (text) {
  assert.ok(
    this.answers.some((answer) => answer.text.includes(text)),
    this.answers.map((answer) => answer.text).join("\n"),
  );
});

Then("the answer shows the order reference and {string}", function (total) {
  const reference = count(this, "SELECT reference FROM orders");
  const [answer] = this.answers;
  assert.equal(answer.status, 200);
  assert.ok(answer.text.includes(reference));
  assert.ok(answer.text.includes(total));
});
