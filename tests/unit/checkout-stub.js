// A checkout service on a store stub, for the unit tests of the checkout rules.
const { createCheckoutService } = require("../../src/checkout/service");
const mug = (price_minor = 950, stock = 5) => ({
  id: 1,
  name: "Mug",
  price_minor,
  currency: "EUR",
  stock,
});
const plate = {
  id: 2,
  name: "Plate",
  price_minor: 400,
  currency: "EUR",
  stock: 10,
};
const DELIVERY = {
  fullName: "Ann Lee",
  street: "1 Road",
  city: "Town",
  postalCode: "0",
  country: "Utopia",
};

// rows: the products of the source. placed: what placeOrder gives.
function setup({ rows = [mug(), plate], result, fail } = {}) {
  const state = { calls: [], placed: [], logged: [] };
  const store = {
    findMany(ids) {
      state.calls.push(ids);
      return rows.filter((row) => ids.includes(row.id));
    },
    placeOrder(data) {
      state.placed.push(data);
      if (fail) throw new Error("SQLITE_ERROR: secret SQL");
      return result;
    },
  };
  const service = createCheckoutService({
    store,
    logger: { error: (...args) => state.logged.push(args) },
  });
  return { service, state };
}

const cart = (...pairs) =>
  pairs.map(([productId, quantity]) => ({ productId, quantity }));
module.exports = { mug, plate, DELIVERY, setup, cart };
