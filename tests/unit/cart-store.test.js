// The cart store of the browser (ADR-01). The storage is a fake localStorage.
const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { createApp } = require("../../src/app");

const KEY = "shoplite.cart";
const DAY_S = 86400;
const NOW_S = 1_800_000_000;
const options = { ttlDays: 30, now: () => NOW_S * 1000 + 999 };
const cart = (lines, changed = NOW_S) => ({ v: 1, changed, lines });
const load = () => import("../../src/public/cart.mjs");

function fakeStorage(text) {
  const items = new Map(text === undefined ? [] : [[KEY, text]]);
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: (key) => items.delete(key),
  };
}

test("TC-05 REQ-04: a written cart is read again", async () => {
  const { writeCart, readCart } = await load();
  const storage = fakeStorage();
  const lines = [
    [1, 2],
    [7, 1],
  ];
  writeCart(storage, cart(lines));
  assert.deepEqual([...storage.items.keys()], [KEY]);
  assert.deepEqual(readCart(storage, options), cart(lines));
});

test("TC-05 REQ-04: the store keeps only IDs and quantities", async () => {
  const { writeCart } = await load();
  const storage = fakeStorage();
  writeCart(storage, { ...cart([[1, 2, "Mug"]]), total: "19.00 EUR" });
  assert.deepEqual(JSON.parse(storage.items.get(KEY)), cart([[1, 2]]));
});

test("TC-06 REQ-05: a cart of 30 days minus 1 s stays", async () => {
  const { readCart } = await load();
  const old = cart([[1, 2]], NOW_S - 30 * DAY_S + 1);
  const storage = fakeStorage(JSON.stringify(old));
  assert.deepEqual(readCart(storage, options), old);
  assert.equal(storage.items.size, 1);
});

for (const days of [30, 31]) {
  test(`TC-06 REQ-05: a cart of ${days} days is cleared`, async () => {
    const { readCart } = await load();
    const old = cart([[1, 2]], NOW_S - days * DAY_S);
    const storage = fakeStorage(JSON.stringify(old));
    assert.deepEqual(readCart(storage, options), cart([]));
    assert.equal(storage.items.size, 0);
  });
}

test("TC-06 REQ-05: the period is a setting", async () => {
  const { readCart } = await load();
  const stored = cart([[1, 2]], NOW_S - DAY_S);
  const storage = fakeStorage(JSON.stringify(stored));
  const result = readCart(storage, { ...options, ttlDays: 1 });
  assert.deepEqual(result.lines, []);
});

test("REQ-05: clearCart removes only the cart", async () => {
  const { clearCart } = await load();
  const storage = fakeStorage(JSON.stringify(cart([[1, 2]])));
  storage.setItem("other", "x");
  clearCart(storage);
  assert.deepEqual([...storage.items.keys()], ["other"]);
});

test("TC-32 REQ-21: each read gives the latest cart", async () => {
  const { readCart } = await load();
  const storage = fakeStorage(JSON.stringify(cart([[1, 1]])));
  assert.deepEqual(readCart(storage, options).lines, [[1, 1]]);
  // Another tab writes the storage.
  const latest = cart([
    [1, 1],
    [2, 1],
  ]);
  storage.setItem(KEY, JSON.stringify(latest));
  assert.deepEqual(readCart(storage, options), latest);
});

test("TC-33 REQ-21: no key gives an empty cart", async () => {
  const { readCart } = await load();
  assert.deepEqual(readCart(fakeStorage(), options), cart([]));
});

const BAD = [
  "{broken",
  "",
  "null",
  "7",
  JSON.stringify({ v: 2, changed: NOW_S, lines: [[1, 1]] }),
  JSON.stringify({ v: 1, lines: [] }),
  JSON.stringify({ v: 1, changed: "1", lines: [] }),
  JSON.stringify({ v: 1, changed: NOW_S, lines: {} }),
  JSON.stringify({ v: 1, changed: NOW_S, lines: [null] }),
];

for (const text of BAD) {
  test(`TC-33 REQ-21: bad value '${text}' is cleared`, async () => {
    const { readCart } = await load();
    const storage = fakeStorage(text);
    assert.deepEqual(readCart(storage, options), cart([]));
    assert.equal(storage.items.size, 0);
  });
}

test("REQ-04: the browser gets the store as a script", async () => {
  const response = await request(createApp({ logger: console })).get(
    "/static/cart.mjs",
  );
  assert.equal(response.status, 200);
  assert.match(response.headers["content-type"], /javascript.*utf-8/i);
});
