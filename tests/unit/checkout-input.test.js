// The delivery input check of the checkout (PBI #55, REQ-04, REQ-05).
const test = require("node:test");
const assert = require("node:assert/strict");
const { FIELDS, parseDelivery } = require("../../src/checkout/input");

const VALID = {
  fullName: "Ann Lee",
  street: "1 Made-up Road",
  city: "Nowhere",
  postalCode: "00000",
  country: "Utopia",
};

function without(field, value) {
  return { ...VALID, [field]: value };
}

test("TC-08 REQ-04: each missing field gives an error", () => {
  assert.deepEqual(FIELDS, [
    "fullName",
    "street",
    "city",
    "postalCode",
    "country",
  ]);
  const result = parseDelivery({});
  assert.deepEqual(Object.keys(result.errors), FIELDS);
  for (const field of FIELDS)
    assert.equal(typeof result.errors[field], "string");
  assert.equal(result.delivery, undefined);
});

test("TC-09 REQ-05: an empty full name gives an error at full name", () => {
  const result = parseDelivery(without("fullName", ""));
  assert.deepEqual(Object.keys(result.errors), ["fullName"]);
});

test("TC-10 REQ-05: a city of 3 spaces gives an error at city", () => {
  const result = parseDelivery(without("city", "   "));
  assert.deepEqual(Object.keys(result.errors), ["city"]);
});

test("TC-11 REQ-05: a street of 101 characters gives an error at street", () => {
  const result = parseDelivery(without("street", "a".repeat(101)));
  assert.deepEqual(Object.keys(result.errors), ["street"]);
});

test("TC-12 REQ-05: an empty country gives an error at country", () => {
  const result = parseDelivery(without("country", ""));
  assert.deepEqual(Object.keys(result.errors), ["country"]);
});

test("TC-13 REQ-05: 1 and 100 characters pass for all 5 fields", () => {
  for (const length of [1, 100]) {
    const body = Object.fromEntries(FIELDS.map((f) => [f, "a".repeat(length)]));
    assert.deepEqual(parseDelivery(body), { delivery: body });
  }
});

test("REQ-05: the value is trimmed before the length check", () => {
  const padded = ` ${"a".repeat(100)} `;
  assert.equal(
    parseDelivery(without("street", padded)).delivery.street.length,
    100,
  );
  assert.equal(parseDelivery(without("city", "  Rome ")).delivery.city, "Rome");
});

test("REQ-05: 100 characters count as characters, not bytes", () => {
  assert.ok(parseDelivery(without("city", "é".repeat(100))).delivery);
  assert.ok(parseDelivery(without("city", "😀".repeat(100))).delivery);
  assert.ok(parseDelivery(without("city", "😀".repeat(101))).errors.city);
});

test("TC-15 REQ-05: a value that is not text gives an error", () => {
  for (const value of [undefined, null, 5, true, ["a"], { a: 1 }]) {
    const result = parseDelivery(without("city", value));
    assert.deepEqual(Object.keys(result.errors), ["city"], String(value));
  }
});

test("TC-15 REQ-05: a body that is not an object gives an error for all", () => {
  for (const body of [undefined, null, "x", 5, []]) {
    const result = parseDelivery(body);
    assert.deepEqual(Object.keys(result.errors), FIELDS);
  }
});

test("REQ-05: an extra field is not in the result", () => {
  const result = parseDelivery({ ...VALID, admin: "yes" });
  assert.deepEqual(result, { delivery: VALID });
});

test("REQ-05: the errors name each field in the message", () => {
  const result = parseDelivery({});
  assert.equal(result.errors.fullName, "Enter your full name");
  assert.equal(result.errors.postalCode, "Enter your postal code");
  assert.equal(
    parseDelivery(without("street", "a".repeat(101))).errors.street,
    "Use 100 characters or fewer for street",
  );
});
