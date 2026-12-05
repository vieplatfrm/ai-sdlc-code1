// The add and the quantity change.
const test = require("node:test");
const assert = require("node:assert/strict");
const { setImmediate: nextTurn } = require("node:timers/promises");
const { createProductSource } = require("../../src/cart/source");
const { NOW_S, MUG, PAN, product, stored, setup } = require("./cart-stub");

const FAILED = "Cart not changed. Try again";
const INVALID = "Enter a whole number of 1 or more";

const add = (cart, productId, quantity, options) =>
  setup(options).service.add({ cart, productId, quantity });
const set = (cart, productId, quantity, options) =>
  setup(options).service.setQuantity({ cart, productId, quantity });
const changed = (...lines) => ({ v: 1, changed: NOW_S, lines });

function rejected(result, status, message) {
  assert.equal(result.status, status);
  assert.equal(result.message, message);
  assert.equal(result.cart, undefined);
}

const many = (count) =>
  Array.from({ length: count }, (_, i) => product(i + 10, `P${i}`, 100, 9));
const fullOf = (count) => stored(...many(count).map(({ id }) => [id, 1]));
const fullStore = { products: [MUG, ...many(50)] };

test("TC-01 TC-07 REQ-01: add with and without a quantity", async () => {
  for (const [given, quantity] of [
    [undefined, 1],
    ["", 1],
    ["3", 3],
    ["5", 5],
  ]) {
    const result = await add(stored(), "1", given);
    assert.equal(result.status, "ok");
    assert.deepEqual(result.cart, changed([1, quantity]));
  }
});

test("TC-02 REQ-01: an unknown or bad product ID is not found", async () => {
  for (const id of ["99", 99, "abc", "0", undefined, ["1"]]) {
    const { service, state } = setup();
    const result = await service.add({ cart: stored(), productId: id });
    rejected(result, "not_found", "Product not found");
    assert.ok(state.calls.flat().every(Number.isSafeInteger));
  }
});

test("TC-03 REQ-02: an add increases the line, also in a full cart", async () => {
  const result = await add(stored([1, 2]), "1", "1");
  assert.deepEqual(result.cart, changed([1, 3]));
  assert.equal(result.lines.length, 1);
  assert.equal(result.total, "28.50 EUR");
  const full = await add(fullOf(50), "10", "1", fullStore);
  assert.equal(full.status, "ok");
});

test("TC-08 REQ-06: a new product needs a free line", async () => {
  const last = await add(fullOf(49), "1", "1", fullStore);
  assert.equal(last.cart.lines.length, 50);
  const full = await add(fullOf(50), "1", "1", fullStore);
  rejected(full, "full", "Cart is full");
  assert.equal(full.lines.length, 50);
  const small = await add(fullOf(2), "1", "1", { ...fullStore, maxLines: 2 });
  rejected(small, "full", "Cart is full");
});

test("TC-10 REQ-07: set a quantity", async () => {
  for (const [given, quantity] of [
    ["1", 1],
    ["5", 5],
    ["005", 5],
  ]) {
    const result = await set(stored([1, 2]), "1", given);
    assert.deepEqual(result.cart, changed([1, quantity]));
  }
});

test("TC-11 TC-12 REQ-08: a bad quantity changes nothing", async () => {
  for (const value of ["-1", "1.5", "abc", "", " 2", "+1", "1e2"]) {
    const result = await set(stored([1, 2]), "1", value);
    rejected(result, "invalid", INVALID);
    assert.equal(result.lines[0].quantity, 2);
  }
  for (const value of ["0", "00"]) {
    rejected(await add(stored(), "1", value), "invalid", INVALID);
  }
  rejected(await set(stored(), "1", "0"), "invalid", INVALID);
});

test("TC-21 TC-23 REQ-14 REQ-15: the stock is the limit", async () => {
  const cart = stored([1, 4]);
  assert.equal((await add(cart, "1", "1")).status, "ok");
  assert.equal((await set(cart, "1", "5")).status, "ok");
  const over = [
    await add(cart, "1", "2"),
    await set(cart, "1", "6"),
    await set(cart, "1", "9".repeat(20)),
  ];
  for (const result of over) {
    rejected(result, "stock", "Only 5 available");
    assert.equal(result.lines[0].quantity, 4);
  }
});

test("TC-22 REQ-14: no add without stock, no lower value above it", async () => {
  const none = { products: [{ ...MUG, stock: 0 }] };
  rejected(await add(stored(), "1", "1", none), "stock", "Only 0 available");
  rejected(await set(stored([1, 9]), "1", "6"), "stock", "Only 5 available");
});

test("TC-25 TC-26 REQ-16 REQ-17: a flag stays until its line changes", async () => {
  const cart = stored([1, 9], [2, 1]);
  const other = await set(cart, "2", "2");
  assert.deepEqual(other.cart, changed([1, 9], [2, 2]));
  assert.equal(other.lines[0].flagged, true);
  const fixed = await set(cart, "1", "5");
  assert.equal(fixed.lines[0].flagged, undefined);
});

test("REQ-07 REQ-18: no set for a missing line or product", async () => {
  const absent = await set(stored([2, 1]), "1", "2");
  rejected(absent, "not_found", "Product not found");
  const gone = await set(stored([1, 1]), "1", "2", { products: [PAN] });
  rejected(gone, "not_found", "Product not available");
});

test("TC-29 REQ-19: a database error changes nothing", async () => {
  const { service, state } = setup();
  state.down = true;
  const cart = stored([1, 2]);
  for (const result of [
    await service.add({ cart, productId: "2" }),
    await service.setQuantity({ cart, productId: "1", quantity: "3" }),
  ]) {
    rejected(result, "unavailable", FAILED);
    assert.deepEqual(result.lines, [{ id: 1, quantity: 2 }]);
    assert.equal(result.total, undefined);
  }
});

test("TC-28 REQ-19: no answer at 3000 ms changes nothing", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const findStock = () => new Promise(() => {});
  const source = createProductSource({ findStock, timeoutMs: 3000 });
  const pending = add(stored(), "1", "1", { source });
  await nextTurn();
  t.mock.timers.tick(3000);
  rejected(await pending, "unavailable", FAILED);
});
