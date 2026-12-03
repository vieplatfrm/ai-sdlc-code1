const test = require("node:test");
const assert = require("node:assert/strict");
const { formatPrice } = require("../../src/catalog/price");

const prices = [
  [950, "9.50 EUR"],
  [0, "0.00 EUR"],
  [5, "0.05 EUR"],
  [1200, "12.00 EUR"],
  [99999999, "999999.99 EUR"],
];

for (const [minor, text] of prices) {
  test(`TC-29 REQ-16: ${minor} minor units show as "${text}"`, () => {
    assert.equal(formatPrice(minor, "EUR"), text);
  });
}
