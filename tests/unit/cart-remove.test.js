// The removal of a line, and the read-only use of the catalog.
const test = require("node:test");
const assert = require("node:assert/strict");
const { createProductSource } = require("../../src/cart/source");
const { createCatalogRepository } = require("../../src/catalog/repository");
const { catalogDb } = require("./catalog-db");
const { NOW_S, stored, setup } = require("./cart-stub");

const remove = (cart, productId, options) =>
  setup(options).service.remove({ cart, productId });
const changed = (...lines) => ({ v: 1, changed: NOW_S, lines });

test("TC-13 REQ-09: remove 1 of 2 lines", async () => {
  const result = await remove(stored([1, 2], [2, 1]), "1");
  assert.equal(result.status, "ok");
  assert.deepEqual(result.cart, changed([2, 1]));
  assert.equal(result.total, "20.00 EUR");
});

test("TC-13 REQ-09: an ID that is not in the cart changes nothing", async () => {
  for (const id of ["7", "abc", undefined]) {
    const result = await remove(stored([1, 2]), id);
    assert.equal(result.status, "ok");
    assert.equal(result.message, undefined);
    assert.deepEqual(result.cart, stored([1, 2]));
  }
  const bad = await remove({ v: 9 }, "1");
  assert.equal(bad.cart, undefined);
  assert.equal(bad.clear, true);
});

test("REQ-09 REQ-10: remove the last line", async () => {
  const result = await remove(stored([1, 2]), "1");
  assert.equal(result.emptyMessage, "Your cart is empty");
  assert.equal(result.total, "0.00 EUR");
  assert.deepEqual(result.cart, changed());
});

test("TC-35 REQ-23: set 0 removes the line, with the source up or down", async () => {
  for (const down of [false, true]) {
    const { service, state } = setup();
    state.down = down;
    const result = await service.setQuantity({
      cart: stored([1, 2]),
      productId: "1",
      quantity: "0",
    });
    assert.equal(result.status, "ok");
    assert.deepEqual(result.cart, changed());
    assert.equal(state.calls.length, 0);
  }
});

test("TC-36 REQ-09: remove while the source is down", async () => {
  const { service, state } = setup();
  state.down = true;
  const result = await service.remove({
    cart: stored([1, 2], [2, 1]),
    productId: "1",
  });
  assert.equal(result.status, "ok");
  assert.equal(result.message, "Prices and stock are not available");
  assert.deepEqual(result.lines, [{ id: 2, quantity: 1 }]);
  assert.deepEqual(result.cart, changed([2, 1]));
});

test("TC-42 REQ-14: the service only reads the catalog", async () => {
  const db = catalogDb([{ name: "Mug", priceMinor: 950, stock: 5 }]);
  const repository = createCatalogRepository(db);
  const used = new Set();
  const spy = new Proxy(repository, {
    get(target, name) {
      used.add(name);
      return target[name];
    },
  });
  const source = createProductSource({
    findStock: (ids) => spy.findStock(ids),
    timeoutMs: 3000,
  });
  const { service } = setup({ source });
  const writes = db.prepare("SELECT total_changes()").pluck();
  const before = writes.get();

  const cart = stored([1, 2]);
  await service.add({ cart, productId: "1" });
  await service.setQuantity({ cart, productId: "1", quantity: "3" });
  await service.remove({ cart: stored([1, 2], [2, 1]), productId: "2" });
  await service.view({ cart });

  assert.deepEqual([...used], ["findStock"]);
  assert.equal(writes.get(), before);
});
