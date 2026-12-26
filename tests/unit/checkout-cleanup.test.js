// The order cleanup (PBI #55, T-05, REQ-16, TC-41 to TC-45).
const test = require("node:test");
const assert = require("node:assert/strict");
const { openDatabase } = require("../../src/db/open");
const { placeOrder, deleteOlderThan } = require("../../src/checkout/orders");
const { startCleanup } = require("../../src/checkout/cleanup");

const DAY = 86400;
const NOW = 1_800_000_000;
const DELIVERY = {
  fullName: "Ann Lee",
  street: "1 Made-up Road",
  city: "Nowhere",
  postalCode: "00000",
  country: "Utopia",
};

function setup(ageDays) {
  const db = openDatabase(":memory:");
  db.prepare(
    "INSERT INTO products (id, name, price_minor, currency, stock) VALUES (1, 'Mug', 950, 'EUR', 5)",
  ).run();
  placeOrder(db, {
    lines: [{ productId: 1, quantity: 2 }],
    delivery: DELIVERY,
    token: "t1",
    now: NOW - ageDays * DAY,
  });
  return db;
}

const count = (db, table) =>
  db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;
const cutoff = NOW - 30 * DAY;

test("TC-41: an order 29 days old stays", () => {
  const db = setup(29);
  assert.equal(deleteOlderThan(db, cutoff), 0);
  assert.equal(count(db, "orders"), 1);
  assert.equal(count(db, "order_lines"), 1);
});

for (const days of [30, 31]) {
  test(`TC-${days === 30 ? 42 : 43}: an order ${days} days old goes with its lines`, () => {
    const db = setup(days);
    assert.equal(deleteOlderThan(db, cutoff), 1);
    assert.equal(count(db, "orders"), 0);
    assert.equal(count(db, "order_lines"), 0);
  });
}

test("TC-45: the cleanup keeps the stock (BR-03)", () => {
  const db = setup(40);
  deleteOlderThan(db, cutoff);
  assert.equal(db.prepare("SELECT stock FROM products").get().stock, 3);
});

test("TC-44: startCleanup runs at start, then each interval", (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const db = setup(31);
  const clock = { now: NOW };
  const handle = startCleanup({
    db,
    intervalMs: 1000,
    logger: { error() {}, info() {} },
    now: () => clock.now,
  });
  assert.equal(count(db, "orders"), 0, "runs once at start");

  clock.now = NOW + 100 * DAY;
  placeOrder(db, {
    lines: [{ productId: 1, quantity: 1 }],
    delivery: DELIVERY,
    token: "t2",
    now: NOW + 60 * DAY,
  });
  t.mock.timers.tick(999);
  assert.equal(count(db, "orders"), 1);
  t.mock.timers.tick(1);
  assert.equal(count(db, "orders"), 0, "runs on the timer");
  handle.stop();
  assert.equal(typeof handle.stop, "function");
});

test("TC-44: the timer does not block exit", () => {
  const db = setup(1);
  const handle = startCleanup({ db, intervalMs: 60000, logger: console });
  assert.equal(handle.timer.hasRef(), false);
  handle.stop();
});

test("a failing delete is logged with no details and does not throw", () => {
  const logs = [];
  const db = setup(1);
  db.close();
  const handle = startCleanup({
    db,
    intervalMs: 60000,
    logger: { error: (...args) => logs.push(args), info() {} },
  });
  handle.stop();
  assert.equal(logs.length, 1);
  assert.equal(logs[0].join(" ").includes("Ann"), false);
});
