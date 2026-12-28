// The order page in Google Chrome (PBI #57, T-07): width and axe checks.
const { Given, When } = require("@cucumber/cucumber");

const SLOW = { timeout: 30000 };

Given(
  "the product name of {string} is {int} characters long",
  function (name, length) {
    this.catalogData
      .prepare("UPDATE products SET name = ? WHERE id = ?")
      .run("M".repeat(length), this.productIds.get(name));
  },
);

// Every database call throws: the page must show the error page (TH-10).
Given("the data store fails on every read", function () {
  this.cartDeps.db = new Proxy(
    {},
    {
      get() {
        return () => {
          throw new Error("store down");
        };
      },
    },
  );
});

function open(world, width, reference) {
  world.cartDeps.db ??= world.catalogData;
  return world.openInBrowser(width, `/orders/${reference}`, world.cartApp());
}

When(
  "a browser {int} pixels wide opens the order page of {string}",
  SLOW,
  async function (width, name) {
    await open(this, width, this.orderRefs.get(name));
  },
);

When(
  "a browser {int} pixels wide opens the order page with the reference {string}",
  SLOW,
  async function (width, reference) {
    await open(this, width, reference);
  },
);
