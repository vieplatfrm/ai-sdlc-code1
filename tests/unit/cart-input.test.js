// The quantity input check of the cart.
const test = require("node:test");
const assert = require("node:assert/strict");
const {
  QUANTITY_MESSAGE,
  parseAddQuantity,
  parseSetQuantity,
} = require("../../src/cart/input");

const REJECT = { error: "Enter a whole number of 1 or more" };

test("TC-11 REQ-08: text that is not a whole number is rejected", () => {
  assert.equal(QUANTITY_MESSAGE, REJECT.error);
  for (const value of ["-1", "1.5", "abc", " 2", "2 ", "+1", "1e2", "2\n"]) {
    assert.deepEqual(parseSetQuantity(value, { inCart: true }), REJECT, value);
    assert.deepEqual(parseAddQuantity(value), REJECT, value);
  }
  for (const value of ["", undefined, null, 2, ["2"], {}]) {
    assert.deepEqual(parseSetQuantity(value, { inCart: true }), REJECT);
  }
  for (const value of [null, 2, ["2"], {}]) {
    assert.deepEqual(parseAddQuantity(value), REJECT);
  }
});

test("TC-12 REQ-08: 0 is rejected on an add and for a new line", () => {
  assert.deepEqual(parseAddQuantity("0"), REJECT);
  assert.deepEqual(parseAddQuantity("00"), REJECT);
  assert.deepEqual(parseSetQuantity("0", { inCart: false }), REJECT);
});

test("REQ-08: 0 is a quantity for an existing line (REQ-23)", () => {
  assert.deepEqual(parseSetQuantity("0", { inCart: true }), { quantity: 0 });
});

test("REQ-08: digits give a quantity, and no add quantity gives 1", () => {
  for (const [text, quantity] of [
    ["1", 1],
    ["5", 5],
    ["005", 5],
  ]) {
    assert.deepEqual(parseSetQuantity(text, { inCart: true }), { quantity });
    assert.deepEqual(parseAddQuantity(text), { quantity });
  }
  assert.deepEqual(parseAddQuantity(undefined), { quantity: 1 });
  assert.deepEqual(parseAddQuantity(""), { quantity: 1 });
});

test("REQ-08: a very long number stays above any stock", () => {
  for (const text of ["9".repeat(20), "9".repeat(400)]) {
    assert.ok(parseAddQuantity(text).quantity > Number.MAX_SAFE_INTEGER);
  }
});
