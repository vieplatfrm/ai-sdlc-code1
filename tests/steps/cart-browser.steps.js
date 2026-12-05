// The cart page with its script in Google Chrome (REQ-04, 05, 21, 22).
// The profile is on disk, so a browser restart keeps localStorage.
const assert = require("node:assert/strict");
const { once } = require("node:events");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { Given, When, Then, After } = require("@cucumber/cucumber");
const { chromium } = require("playwright-core");

const KEY = "shoplite.cart";
const SLOW = { timeout: 30000 };

async function launch(world) {
  world.context = await chromium.launchPersistentContext(world.profile, {
    channel: "chrome",
  });
  world.context.setDefaultTimeout(10000);
  world.context.on("dialog", (dialog) => {
    world.dialogs.push(dialog.message());
    dialog.dismiss();
  });
  world.page = world.context.pages()[0] ?? (await world.context.newPage());
}

// The script removes the <noscript> element when it shows the first answer.
const ready = (page) =>
  page.waitForSelector("main noscript", { state: "detached" });

async function openCart(world, page = world.page) {
  await page.goto(world.cartUrl);
  await ready(page);
}

const write = (page, text) =>
  page.evaluate(
    ([key, value]) => globalThis.localStorage.setItem(key, value),
    [KEY, text],
  );

const read = (page) =>
  page.evaluate((key) => globalThis.localStorage.getItem(key), KEY);

async function start(world) {
  // The app starts on the first request, so later steps can still fail it.
  const app = world.cartApp();
  world.webServer = app.listen(0, "127.0.0.1");
  await once(world.webServer, "listening");
  const { port } = world.webServer.address();
  world.cartUrl = `http://127.0.0.1:${port}/cart`;
  world.profile = await fs.mkdtemp(path.join(os.tmpdir(), "shoplite-"));
  world.dialogs = [];
  await launch(world);
  await openCart(world);
  await write(world.page, JSON.stringify(world.cart));
  await world.page.reload();
  await ready(world.page);
  await world.page.evaluate(() => (globalThis.sameDocument = true));
}

// The script turns the button on when it can send the form.
const addButton = (page) =>
  page.getByRole("button", { name: "Add to cart", disabled: false });

async function openProduct(world, name, page = world.page) {
  const url = new URL(`/products/${world.productIds.get(name)}`, world.cartUrl);
  await page.goto(url.href);
  await addButton(page).waitFor();
}

const quantityInput = (page, name) =>
  page.getByLabel(`Quantity of ${name}`, { exact: true });

async function enterQuantity(page, name, quantity) {
  await quantityInput(page, name).fill(quantity);
  await quantityInput(page, name).press("Enter");
}

// Wait for the value, then compare, so that a failure shows the difference.
async function eventually(read, expected) {
  const end = Date.now() + 5000;
  let actual = await read();
  while (actual !== expected && Date.now() < end) {
    await new Promise((resolve) => setTimeout(resolve, 50));
    actual = await read();
  }
  assert.equal(actual, expected);
}

const showsQuantity = (page, name, quantity) =>
  eventually(() => quantityInput(page, name).inputValue(), String(quantity));

Given(
  "the browser has the stored cart and shows the cart page",
  SLOW,
  async function () {
    await start(this);
  },
);

Given("a second tab shows the cart page", SLOW, async function () {
  this.second = await this.context.newPage();
  await openCart(this, this.second);
});

Given(
  "the browser has the stored cart and shows the product page of {string}",
  SLOW,
  async function (name) {
    await start(this);
    await openProduct(this, name);
  },
);

Given(
  "a second tab shows the product page of {string}",
  SLOW,
  async function (name) {
    this.second = await this.context.newPage();
    await openProduct(this, name, this.second);
  },
);

Given("the browser is {int} pixels wide", async function (width) {
  await this.page.setViewportSize({ width, height: 800 });
});

When("the shopper adds the product with quantity {string}", async function (q) {
  this.productUrl = this.page.url();
  await this.page.getByLabel("Quantity", { exact: true }).fill(q);
  await addButton(this.page).click();
});

When("the shopper adds the product in the second tab", async function () {
  await addButton(this.second).click();
  await this.second.waitForURL(this.cartUrl);
});

Then("the browser opens the cart page", async function () {
  await this.page.waitForURL(this.cartUrl);
  await ready(this.page);
});

Then("the browser stays on the product page", function () {
  assert.equal(this.page.url(), this.productUrl);
});

Given("the data source now fails", function () {
  this.catalogData.exec("ALTER TABLE products RENAME TO gone");
});

Given("the browser has no network", async function () {
  await this.context.setOffline(true);
});

Given(
  "the stored cart of the browser is replaced by a bad quantity",
  SLOW,
  async function () {
    await start(this);
    const [[id]] = this.cart.lines;
    await write(this.page, JSON.stringify({ ...this.cart, lines: [[id, -1]] }));
  },
);

Given(
  "the stored cart of the browser is replaced by {int} lines",
  SLOW,
  async function (count) {
    await start(this);
    const lines = Array.from({ length: count }, (_, i) => [i + 1, 1]);
    await write(this.page, JSON.stringify({ ...this.cart, lines }));
  },
);

When("the shopper reloads the page", SLOW, async function () {
  await this.page.reload();
  await ready(this.page);
});

When(
  "the shopper restarts the same browser and opens the cart page",
  SLOW,
  async function () {
    await this.context.close();
    await launch(this);
    await openCart(this);
  },
);

When(
  "the shopper enters quantity {string} for {string} on the page",
  async function (quantity, name) {
    await enterQuantity(this.page, name, quantity);
  },
);

When(
  "the shopper enters quantity {string} for {string} in the second tab",
  async function (quantity, name) {
    await enterQuantity(this.second, name, quantity);
    await showsQuantity(this.second, name, quantity);
    // The first tab gets the storage event and shows the new cart.
    await showsQuantity(this.page, name, quantity);
  },
);

When("the shopper removes {string} on the page", async function (name) {
  await this.page.getByRole("button", { name: `Remove ${name}` }).click();
});

Then(
  "the page shows {string} with quantity {int}",
  async function (name, quantity) {
    await showsQuantity(this.page, name, quantity);
  },
);

Then(
  "the second tab shows {string} with quantity {int}",
  async function (name, quantity) {
    await showsQuantity(this.second, name, quantity);
  },
);

Then("the page shows the message {string}", async function (message) {
  const status = this.page.getByRole("status");
  await eventually(async () => (await status.textContent()).trim(), message);
});

Then("the page shows the total {string}", async function (total) {
  await this.page.getByText(`Total: ${total}`).waitFor();
});

Then(
  "the stored cart of the browser has {int} {string}",
  async function (quantity, name) {
    const id = this.productIds.get(name);
    await eventually(async () => {
      const { lines } = JSON.parse(await read(this.page));
      return lines.find(([lineId]) => lineId === id)?.[1];
    }, quantity);
  },
);

Then("the browser has no stored cart", async function () {
  await eventually(() => read(this.page), null);
});

Then("the focus is on the message", async function () {
  await eventually(
    () =>
      this.page.evaluate(() =>
        globalThis.document.activeElement.getAttribute("role"),
      ),
    "status",
  );
});

Then("the page did not reload", async function () {
  assert.equal(await this.page.evaluate(() => globalThis.sameDocument), true);
});

Then("no script of the name ran", async function () {
  assert.deepEqual(this.dialogs, []);
  assert.equal(await this.page.locator("main img").count(), 0);
});

After(async function () {
  if (this.context) await this.context.close();
  if (this.profile) {
    await fs.rm(this.profile, { recursive: true, force: true });
  }
});
