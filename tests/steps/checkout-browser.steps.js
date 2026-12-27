// The checkout page with its script in Google Chrome (PBI #55, T-08).
const assert = require("node:assert/strict");
const { Given, When, Then } = require("@cucumber/cucumber");

const SLOW = { timeout: 30000 };
const KEY = "shoplite.cart";
const DELIVERY = {
  fullName: "Ann Lee",
  street: "1 Road",
  city: "Town",
  postalCode: "0",
  country: "Utopia",
};

const fill = async (page, values) => {
  for (const [name, value] of Object.entries(values)) {
    await page.locator(`[name="${name}"]`).fill(value);
  }
};

const stored = (page) =>
  page.evaluate((key) => globalThis.localStorage.getItem(key), KEY);

const orders = (world) =>
  world.catalogData.prepare("SELECT COUNT(*) FROM orders").pluck().get();

Given(
  "the browser shows the checkout page with the stored cart",
  SLOW,
  async function () {
    this.cartDeps.db = this.catalogData;
    await this.openInBrowser(800, "/cart", this.cartApp());
    await this.page.evaluate(
      ([key, cart]) => globalThis.localStorage.setItem(key, cart),
      [KEY, JSON.stringify(this.cart)],
    );
    await this.page.goto(new URL("/checkout", this.page.url()).href);
    await this.page.locator("#delivery").waitFor();
  },
);

When(
  "the shopper fills the delivery form and places the order",
  async function () {
    await fill(this.page, DELIVERY);
    await this.page.getByRole("button", { name: "Place order" }).click();
  },
);

When("the shopper places the order with an empty city", async function () {
  // The browser blocks an empty required field, so the script gets spaces.
  await fill(this.page, { ...DELIVERY, city: "   " });
  await this.page.getByRole("button", { name: "Place order" }).click();
});

When("the shopper places the order twice", SLOW, async function () {
  await fill(this.page, DELIVERY);
  // Both clicks run in one task, before the first answer comes back.
  await this.page.evaluate(() => {
    const button = globalThis.document.querySelector("#delivery button");
    button.click();
    button.click();
  });
  await this.page.locator("#confirmation").waitFor();
});

Then(
  "the page shows the order confirmation with total {string}",
  async function (total) {
    const box = this.page.locator("#confirmation");
    await box.waitFor();
    assert.match(await box.textContent(), new RegExp(`Total: ${total}`));
  },
);

Then("the checkout shows the message {string}", async function (message) {
  const alert = this.page.getByRole("alert");
  await alert.waitFor();
  assert.equal((await alert.textContent()).trim(), message);
});

Then(
  "the stored cart has {int} {string} in the browser",
  async function (quantity, name) {
    const { lines } = JSON.parse(await stored(this.page));
    assert.deepEqual(
      lines.find(([id]) => id === this.productIds.get(name)),
      [this.productIds.get(name), quantity],
    );
  },
);

Then("the delivery form keeps the values", async function () {
  assert.equal(
    await this.page.locator('[name="fullName"]').inputValue(),
    "Ann Lee",
  );
  assert.equal(
    await this.page.locator('[name="street"]').inputValue(),
    "1 Road",
  );
});

Then(
  "the city field points to its error with aria-describedby",
  async function () {
    const city = this.page.locator('[name="city"][aria-describedby]');
    await city.waitFor();
    const id = await city.getAttribute("aria-describedby");
    await this.page.locator(`#${id}`).waitFor();
    assert.match(await this.page.locator(`#${id}`).textContent(), /city/);
  },
);

Then("the browser has no order", function () {
  assert.equal(orders(this), 0);
});

Then("the shop has {int} order", function (count) {
  assert.equal(orders(this), count);
});

Then("the stock of {string} in the shop is {int}", function (name, stock) {
  const row = this.catalogData
    .prepare("SELECT stock FROM products WHERE id = ?")
    .pluck()
    .get(this.productIds.get(name));
  assert.equal(row, stock);
});

Then("the checkout shows the new total {string}", async function (total) {
  const box = this.page.locator("#review");
  await box.getByText(`Total: ${total}`).waitFor();
});
