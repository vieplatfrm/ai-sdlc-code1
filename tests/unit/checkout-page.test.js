// The checkout page script: the token (REQ-13).
const test = require("node:test");
const assert = require("node:assert/strict");
const { webcrypto } = require("node:crypto");

test("REQ-13: a token has 22 base64url characters", async () => {
  const { newToken } = await import("../../src/public/checkout-page.mjs");
  const token = newToken(webcrypto);
  assert.match(token, /^[A-Za-z0-9_-]{22}$/);
});

test("REQ-13: two tokens differ", async () => {
  const { newToken } = await import("../../src/public/checkout-page.mjs");
  assert.notEqual(newToken(webcrypto), newToken(webcrypto));
});

test("REQ-14: the page gives the script the cart age limit", () => {
  const { checkoutPage } = require("../../src/checkout/views");
  assert.match(checkoutPage(30), /data-ttl-days="30"/);
});

test("REQ-14: the cart page links to the checkout when it has lines", () => {
  const { cartMain } = require("../../src/cart/views");
  const line = {
    productId: 1,
    name: "Mug",
    unitPrice: "9.50 EUR",
    quantity: 1,
    lineTotal: "9.50 EUR",
  };
  assert.match(
    cartMain({ lines: [line], total: "9.50 EUR" }),
    /href="\/checkout"/,
  );
  assert.doesNotMatch(cartMain({ lines: [], total: "0.00 EUR" }), /\/checkout/);
});
