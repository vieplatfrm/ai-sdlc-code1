// The view rules of the checkout service (PBI #55, T-04).
const test = require("node:test");
const assert = require("node:assert/strict");
const { mug, plate, setup, cart } = require("./checkout-stub");

test("TC-01: view shows name, price, quantity, line total and total", async () => {
  const { service } = setup();
  const view = await service.view({ cart: cart([1, 2]) });
  assert.equal(view.status, "ok");
  assert.deepEqual(view.lines, [
    {
      productId: 1,
      name: "Mug",
      unitPrice: "9.50 EUR",
      quantity: 2,
      lineTotal: "19.00 EUR",
    },
  ]);
  assert.equal(view.total, "19.00 EUR");
  assert.equal(view.totalMinor, 1900);
});

test("TC-02: two lines have their own totals and a summed total", async () => {
  const { service } = setup();
  const view = await service.view({ cart: cart([1, 1], [2, 3]) });
  assert.deepEqual(
    view.lines.map((l) => l.lineTotal),
    ["9.50 EUR", "12.00 EUR"],
  );
  assert.equal(view.total, "21.50 EUR");
});

test("TC-04: empty cart on view gives the message and no place action", async () => {
  const { service, state } = setup();
  const view = await service.view({ cart: [] });
  assert.equal(view.status, "empty");
  assert.equal(view.message, "Your cart is empty");
  assert.equal(view.canPlace, false);
  assert.equal(state.calls.length, 0);
});

test("TC-04: a cart that is not a list is empty", async () => {
  const { service } = setup();
  for (const bad of [undefined, null, "x", {}]) {
    assert.equal((await service.view({ cart: bad })).status, "empty");
  }
});

test("TC-24: view flags a quantity above stock", async () => {
  const { service } = setup({ rows: [mug(950, 3)] });
  const view = await service.view({ cart: cart([1, 4]) });
  assert.equal(view.lines[0].message, "Only 3 available");
  assert.equal(view.canPlace, false);
});

test("TC-26: a quantity equal to stock can be placed", async () => {
  const { service } = setup({ rows: [mug(950, 3)] });
  const view = await service.view({ cart: cart([1, 3]) });
  assert.equal(view.lines[0].message, undefined);
  assert.equal(view.canPlace, true);
});

test("TC-30: view flags a gone product and leaves it out of the total", async () => {
  const { service } = setup({ rows: [plate] });
  const view = await service.view({ cart: cart([1, 1], [2, 1]) });
  assert.equal(view.lines[0].message, "Product not available");
  assert.equal(view.total, "4.00 EUR");
  assert.equal(view.canPlace, false);
});

test("TC-34: view flags a gone product and a short line together", async () => {
  const { service } = setup({ rows: [plate] });
  const view = await service.view({ cart: cart([1, 1], [2, 99]) });
  assert.equal(view.lines[0].message, "Product not available");
  assert.equal(view.lines[1].message, "Only 10 available");
});
