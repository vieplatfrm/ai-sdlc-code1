// The codec of the cart in a request body (ADR-01, TH-01, TH-02).
const test = require("node:test");
const assert = require("node:assert/strict");
const { createCartCodec } = require("../../src/cart/payload");

const DAY_S = 86400;
const NOW_S = 1_800_000_000;
const codec = (options) =>
  createCartCodec({
    maxLines: 50,
    ttlDays: 30,
    now: () => NOW_S * 1000 + 999,
    ...options,
  });
const cart = (lines, changed = NOW_S) => ({ v: 1, changed, lines });
const linesOf = (count) => Array.from({ length: count }, (_, i) => [i + 1, 1]);
const BAD = { status: "bad", changed: undefined, lines: [] };

test("TC-37 REQ-08: a good cart gives its lines", () => {
  assert.deepEqual(
    codec().read(
      cart([
        [1, 2],
        [7, 1],
      ]),
    ),
    {
      status: "ok",
      changed: NOW_S,
      lines: [
        { id: 1, quantity: 2 },
        { id: 7, quantity: 1 },
      ],
    },
  );
  assert.equal(codec().read(cart([])).status, "ok");
});

test("TC-37 REQ-08: a bad shape gives an empty cart", () => {
  const values = [
    undefined,
    null,
    "{}",
    7,
    [],
    {},
    { v: 2, changed: NOW_S, lines: [] },
    { v: "1", changed: NOW_S, lines: [] },
    { v: 1, lines: [] },
    cart([], "1"),
    cart([], -1),
    cart([], 1.5),
    cart(undefined),
    cart({}),
    cart([1]),
    cart([null]),
    cart([[1]]),
    cart([[1, 1, 950]]),
    cart([{ id: 1, quantity: 1 }]),
  ];
  for (const value of values) {
    assert.deepEqual(codec().read(value), BAD, JSON.stringify(value));
  }
});

test("TC-37 REQ-08: a bad ID or quantity gives an empty cart", () => {
  const bad = [0, -1, 1.5, "1", null, Number.MAX_SAFE_INTEGER + 1];
  for (const value of bad) {
    for (const line of [
      [value, 1],
      [1, value],
    ]) {
      assert.deepEqual(codec().read(cart([[2, 1], line])), BAD, String(value));
    }
  }
  const twice = cart([
    [1, 1],
    [1, 2],
  ]);
  assert.deepEqual(codec().read(twice), BAD);
});

test("TC-38 REQ-08: more lines than the limit give an empty cart", () => {
  assert.equal(codec().read(cart(linesOf(50))).lines.length, 50);
  assert.deepEqual(codec().read(cart(linesOf(51))), BAD);
  const small = codec({ maxLines: 10 });
  assert.equal(small.read(cart(linesOf(10))).status, "ok");
  assert.deepEqual(small.read(cart(linesOf(11))), BAD);
});

test("TC-39 REQ-13: price, total and stock fields are never used", () => {
  const body = { ...cart([[1, 2]]), price: 1, total: 2, stock: 99 };
  assert.deepEqual(codec().read(body), {
    status: "ok",
    changed: NOW_S,
    lines: [{ id: 1, quantity: 2 }],
  });
});

test("TC-06 REQ-05: a cart of 30 days or more is empty", () => {
  const age = (seconds, options) =>
    codec(options).read(cart([[1, 2]], NOW_S - seconds));
  assert.equal(age(30 * DAY_S - 1).status, "ok");
  for (const seconds of [30 * DAY_S, 31 * DAY_S]) {
    assert.deepEqual(age(seconds), {
      status: "old",
      changed: undefined,
      lines: [],
    });
  }
  assert.equal(age(DAY_S, { ttlDays: 1 }).status, "old");
});

test("TC-07 REQ-05: a written cart has the server time", () => {
  const written = codec().write([{ id: 1, quantity: 2, price: 950 }]);
  assert.deepEqual(written, cart([[1, 2]]));
  assert.equal(codec().read(written).status, "ok");
});

test("REQ-05: the default clock is the system time", () => {
  const before = Math.floor(Date.now() / 1000);
  const { changed } = createCartCodec({ maxLines: 50, ttlDays: 30 }).write([]);
  assert.ok(changed >= before && changed <= Math.floor(Date.now() / 1000));
});
