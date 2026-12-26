// The place rules of the checkout service (PBI #55, T-04).
const test = require("node:test");
const assert = require("node:assert/strict");
const { createCheckoutService } = require("../../src/checkout/service");
const { DELIVERY, setup, cart } = require("./checkout-stub");

test("TC-05: empty cart on place creates no order", async () => {
  const { service, state } = setup();
  const result = await service.place({
    cart: [],
    delivery: DELIVERY,
    token: "t",
  });
  assert.equal(result.status, "empty");
  assert.equal(result.message, "Your cart is empty");
  assert.equal(state.placed.length, 0);
});

test("TC-24: place shows 'Only N available' for the line, also 0", async () => {
  const { service } = setup({
    result: {
      status: "stock",
      lines: [
        { productId: 1, available: 3 },
        { productId: 2, available: 0 },
      ],
    },
  });
  const result = await service.place({
    cart: cart([1, 4], [2, 1]),
    delivery: DELIVERY,
    token: "t",
  });
  assert.equal(result.status, "stock");
  assert.deepEqual(result.lines, [
    { productId: 1, available: 3, message: "Only 3 available" },
    { productId: 2, available: 0, message: "Only 0 available" },
  ]);
});

test("TC-30: place shows 'Product not available'", async () => {
  const { service } = setup({ result: { status: "gone", productIds: [1] } });
  const result = await service.place({
    cart: cart([1, 1]),
    delivery: DELIVERY,
    token: "t",
  });
  assert.equal(result.status, "gone");
  assert.equal(result.message, "Product not available");
  assert.deepEqual(result.productIds, [1]);
});

test("TC-32: a changed price gives the message and the new total", async () => {
  const { service } = setup({
    result: { status: "price_changed", totalMinor: 1000, currency: "EUR" },
  });
  const result = await service.place({
    cart: cart([1, 1]),
    delivery: DELIVERY,
    token: "t",
    seenTotal: 950,
  });
  assert.equal(result.status, "price_changed");
  assert.equal(result.message, "Prices changed. Review your cart");
  assert.equal(result.total, "10.00 EUR");
  assert.equal(result.totalMinor, 1000);
});

test("TC-16: place passes only ids, quantities, delivery, token and seen total", async () => {
  const { service, state } = setup({
    result: {
      status: "placed",
      reference: "R".repeat(22),
      totalMinor: 1900,
      currency: "EUR",
    },
  });
  const result = await service.place({
    cart: [{ productId: 1, quantity: 2, price_minor: 1, unitPrice: 1 }],
    delivery: DELIVERY,
    token: "tok",
    seenTotal: 1900,
  });
  assert.deepEqual(state.placed, [
    {
      lines: [{ productId: 1, quantity: 2 }],
      delivery: DELIVERY,
      token: "tok",
      seenTotal: 1900,
    },
  ]);
  assert.equal(result.status, "placed");
  assert.equal(result.reference, "R".repeat(22));
  assert.equal(result.total, "19.00 EUR");
});

test("TC-35: a repeated token gives the same result with repeated true", async () => {
  const { service } = setup({
    result: {
      status: "placed",
      repeated: true,
      reference: "abc",
      totalMinor: 950,
      currency: "EUR",
    },
  });
  const result = await service.place({
    cart: cart([1, 1]),
    delivery: DELIVERY,
    token: "t",
  });
  assert.equal(result.repeated, true);
  assert.equal(result.reference, "abc");
});

test("TC-39: a store error gives a generic message and logs no details", async () => {
  const { service, state } = setup({ fail: true });
  const result = await service.place({
    cart: cart([1, 1]),
    delivery: DELIVERY,
    token: "t",
  });
  assert.equal(result.status, "error");
  assert.equal(result.message, "Order not placed. Try again");
  assert.doesNotMatch(JSON.stringify(result), /SQL/);
  assert.equal(state.logged.length, 1);
  assert.doesNotMatch(JSON.stringify(state.logged), /Ann Lee|1 Road/);
});

test("TC-39: a bad line gives the generic error and calls no store", async () => {
  const { service, state } = setup();
  const result = await service.place({
    cart: [{ productId: "1", quantity: 1 }],
    delivery: DELIVERY,
    token: "t",
  });
  assert.equal(result.status, "error");
  assert.equal(state.placed.length, 0);
});

test("TC-39: a view with a failing source gives the generic error", async () => {
  const store = {
    findMany() {
      throw new Error("boom");
    },
    placeOrder() {},
  };
  const logged = [];
  const service = createCheckoutService({
    store,
    logger: { error: (...a) => logged.push(a) },
  });
  const view = await service.view({ cart: cart([1, 1]) });
  assert.equal(view.status, "error");
  assert.equal(view.message, "Prices and stock are not available");
  assert.equal(view.canPlace, false);
  assert.equal(logged.length, 1);
});

test("TC-34: place keeps the order of the store result: gone before stock", async () => {
  // The store checks gone, then stock, then price. The service passes it on.
  const { service } = setup({ result: { status: "gone", productIds: [1] } });
  const result = await service.place({
    cart: cart([1, 1], [2, 99]),
    delivery: DELIVERY,
    token: "t",
    seenTotal: 1,
  });
  assert.equal(result.status, "gone");
});
