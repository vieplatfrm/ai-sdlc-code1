// The order page helpers (PBI #57, T-01, TC-07 to TC-09, TC-21 to TC-23).
const test = require("node:test");
const assert = require("node:assert/strict");
const { newReference } = require("../../src/checkout/reference");
const { isReference } = require("../../src/orders/reference");
const { formatMinor } = require("../../src/orders/money");

test("TC-21: isReference accepts a generated reference", () => {
  for (let i = 0; i < 50; i += 1) {
    assert.equal(isReference(newReference()), true);
  }
});

test("TC-22: isReference rejects a wrong length or type", () => {
  const good = "A".repeat(22);
  for (const text of [
    "abc",
    "",
    "A".repeat(21),
    "A".repeat(23),
    "A".repeat(200),
  ]) {
    assert.equal(isReference(text), false, text);
  }
  assert.equal(isReference(good + "\n"), false);
  for (const value of [undefined, null, 5, {}, [good]]) {
    assert.equal(isReference(value), false);
  }
});

test("TC-23: isReference rejects forbidden characters", () => {
  for (const bad of ["+", "/", "=", " ", "\0", "'", "é"]) {
    assert.equal(isReference("A".repeat(21) + bad), false, JSON.stringify(bad));
  }
  assert.equal(isReference("-_".repeat(11)), true);
});

test("TC-07: formatMinor gives 9.50 EUR", () => {
  assert.equal(formatMinor(950, "EUR"), "9.50 EUR");
});

test("TC-08: formatMinor uses integer math", () => {
  assert.equal(formatMinor(0, "EUR"), "0.00 EUR");
  assert.equal(formatMinor(5, "EUR"), "0.05 EUR");
  assert.equal(formatMinor(100, "EUR"), "1.00 EUR");
  assert.equal(formatMinor(99999999, "EUR"), "999999.99 EUR");
});

test("TC-09: formatMinor throws for another currency or a bad amount", () => {
  assert.throws(() => formatMinor(950, "USD"));
  assert.throws(() => formatMinor(9.5, "EUR"));
  assert.throws(() => formatMinor(-1, "EUR"));
  assert.throws(() => formatMinor("950", "EUR"));
});
