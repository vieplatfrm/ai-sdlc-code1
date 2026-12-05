// The cart open: lines, flags and the total.
const test = require("node:test");
const assert = require("node:assert/strict");
const { BEFORE_S, MUG, PAN, product, stored, setup } = require("./cart-stub");

const view = (cart, options) => setup(options).service.view({ cart });

test("TC-14 REQ-10: a cart with 0 lines is empty, with no source call", async () => {
  const { service, state } = setup();
  state.down = true;
  assert.deepEqual(await service.view({ cart: stored() }), {
    status: "ok",
    lines: [],
    emptyMessage: "Your cart is empty",
    total: "0.00 EUR",
    cart: stored(),
  });
  assert.equal(state.calls.length, 0);
});

test("TC-04 REQ-11: a line has the shown fields only", async () => {
  const result = await view(stored([1, 3]));
  assert.deepEqual(result.lines, [
    {
      id: 1,
      name: "Mug",
      unitPrice: "9.50 EUR",
      quantity: 3,
      lineTotal: "28.50 EUR",
    },
  ]);
  assert.equal(result.total, "28.50 EUR");
});

test("TC-15 REQ-11: the total is the sum of the available lines", async () => {
  assert.equal((await view(stored([1, 2], [2, 1]))).total, "39.00 EUR");
  assert.equal((await view(stored([8, 2], [9, 1]))).total, "0.00 EUR");
});

test("TC-16 REQ-11 REQ-16: a flagged line stays in the total", async () => {
  const result = await view(stored([1, 4]), {
    products: [{ ...MUG, stock: 0 }],
  });
  assert.equal(result.total, "38.00 EUR");
});

test("TC-17 REQ-11: the sum of 50 lines of 0.10 is exact", async () => {
  const products = Array.from({ length: 50 }, (_, i) =>
    product(i + 1, `P${i}`, 10, 1),
  );
  const cart = stored(...products.map(({ id }) => [id, 1]));
  assert.equal((await view(cart, { products })).total, "5.00 EUR");
});

test("TC-18 REQ-11: each call uses new values and 1 source call", async () => {
  const { service, state } = setup();
  const cart = stored([1, 2], [2, 1]);
  assert.equal((await service.view({ cart })).total, "39.00 EUR");
  state.products = [{ ...MUG, price_minor: 1000, stock: 1 }, PAN];
  const second = await service.view({ cart });
  assert.equal(second.total, "40.00 EUR");
  assert.equal(second.lines[0].flagged, true);
  assert.deepEqual(state.calls, [
    [1, 2],
    [1, 2],
  ]);
});

test("TC-24 REQ-16: only a quantity above the stock is flagged", async () => {
  const line = async (quantity, stock) =>
    (await view(stored([1, quantity]), { products: [{ ...MUG, stock }] }))
      .lines[0];
  assert.equal((await line(5, 5)).flagged, undefined);
  for (const [quantity, stock] of [
    [6, 5],
    [4, 0],
  ]) {
    const flagged = await line(quantity, stock);
    assert.equal(flagged.flagged, true);
    assert.equal(flagged.available, stock);
    assert.equal(flagged.message, `Only ${stock} available`);
    assert.equal(flagged.quantity, quantity);
  }
});

test("TC-26 REQ-17: a view keeps a flagged quantity and the change time", async () => {
  const result = await view(stored([1, 9]));
  assert.deepEqual(result.cart, stored([1, 9]));
  assert.equal(result.cart.changed, BEFORE_S);
});

test("TC-27 REQ-18: a missing product keeps its line, not in the total", async () => {
  const result = await view(stored([1, 1], [2, 1]), { products: [PAN] });
  assert.deepEqual(result.lines[0], {
    id: 1,
    quantity: 1,
    message: "Product not available",
  });
  assert.equal(result.total, "20.00 EUR");
  assert.deepEqual(result.cart.lines, [
    [1, 1],
    [2, 1],
  ]);
});

test("TC-31 REQ-20: a source failure gives no prices, totals or cart", async () => {
  const { service, state } = setup();
  state.down = true;
  assert.deepEqual(await service.view({ cart: stored([1, 2]) }), {
    status: "ok",
    message: "Prices and stock are not available",
    lines: [{ id: 1, quantity: 2 }],
  });
  // TH-08: the details go to the log only.
  assert.match(String(state.logged[0][1]), /secret SQL/);
});

test("REQ-10: a bad or old cart is empty and tells to clear the store", async () => {
  const old = { v: 1, changed: 1, lines: [[1, 2]] };
  for (const cart of [undefined, { v: 9 }, old]) {
    assert.deepEqual(await view(cart), {
      status: "ok",
      lines: [],
      emptyMessage: "Your cart is empty",
      total: "0.00 EUR",
      clear: true,
    });
  }
});
