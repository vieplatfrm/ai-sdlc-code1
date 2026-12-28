// The checkout HTML (PBI #55, T-06): REQ-01, REQ-02, REQ-03, REQ-04, TH-02.
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  checkoutPage,
  confirmationFragment,
  reviewFragment,
  NOTICE,
} = require("../../src/checkout/views");

const okResult = (lines) => ({
  status: "ok",
  lines,
  total: "19.00 EUR",
  canPlace: lines.every((line) => !line.message),
});
const mug = {
  productId: 1,
  name: "Mug",
  unitPrice: "9.50 EUR",
  quantity: 2,
  lineTotal: "19.00 EUR",
};

test("TC-01 the review shows name, price, quantity, line total and total", () => {
  const text = reviewFragment(okResult([mug]));
  for (const part of [
    "Mug",
    "9.50 EUR",
    ">2<",
    "19.00 EUR",
    "Total: 19.00 EUR",
  ]) {
    assert.ok(text.includes(part), part);
  }
  assert.match(text, /data-can-place/);
});

test("a line with a message shows it and blocks the order", () => {
  const line = { ...mug, message: "Only 1 available" };
  const text = reviewFragment(okResult([line]));
  assert.ok(text.includes("Only 1 available"));
  assert.doesNotMatch(text, /data-can-place/);
});

test("a gone product shows its ID", () => {
  const text = reviewFragment(
    okResult([{ productId: 7, quantity: 1, message: "Product not available" }]),
  );
  assert.ok(text.includes("Product 7"));
  assert.ok(text.includes("Product not available"));
});

test("TC-04 an empty cart shows the message and no place action", () => {
  const text = reviewFragment({
    status: "empty",
    message: "Your cart is empty",
    canPlace: false,
  });
  assert.ok(text.includes("Your cart is empty"));
  assert.doesNotMatch(text, /data-can-place|<form|<table/);
});

test("TC-53 the review escapes a product name", () => {
  const text = reviewFragment(
    okResult([{ ...mug, name: "<script>alert(1)</script>" }]),
  );
  assert.doesNotMatch(text, /<script>/);
  assert.ok(text.includes("&lt;script&gt;"));
});

test("TC-06 the notice is above the delivery form", () => {
  const text = checkoutPage();
  assert.equal(
    NOTICE,
    "Enter made-up data only. ShopLite deletes orders after 30 days.",
  );
  assert.ok(text.indexOf(NOTICE) > -1);
  assert.ok(text.indexOf(NOTICE) < text.indexOf("<form"));
});

test("TC-07 the form has 5 required fields with labels", () => {
  const text = checkoutPage();
  for (const [name, label] of [
    ["fullName", "Full name"],
    ["street", "Street"],
    ["city", "City"],
    ["postalCode", "Postal code"],
    ["country", "Country"],
  ]) {
    const input = text.match(new RegExp(`<input[^>]*name="${name}"[^>]*>`));
    assert.ok(input, name);
    assert.match(input[0], /\brequired\b/);
    assert.match(input[0], /maxlength="100"/);
    assert.ok(text.includes(`>${label}</label>`), label);
  }
});

test("the page loads the page script as a module with no inline code", () => {
  const text = checkoutPage();
  assert.match(
    text,
    /<script[^>]*type="module"[^>]*src="\/static\/checkout-page\.mjs"/,
  );
  assert.match(text, /<noscript>/);
  assert.match(text, /role="status"/);
});

test("TC-03 the confirmation links to the order page", () => {
  const reference = "AbC_dEf-0123456789xyZ_";
  const text = confirmationFragment({ reference, total: "19.00 EUR" });
  assert.equal(text.match(/<a /g).length, 1);
  assert.match(text, new RegExp(`<a href="/orders/${reference}">`));
});

test("TC-03 the link is escaped like all values", () => {
  const text = confirmationFragment({ reference: '"><b>', total: "1 EUR" });
  assert.doesNotMatch(text, /<b>/);
});
