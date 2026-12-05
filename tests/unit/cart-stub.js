// A cart service on a source stub, for the unit tests of the cart rules.
const { createCartCodec } = require("../../src/cart/payload");
const { createCartService } = require("../../src/cart/service");

const NOW_S = 1_800_000_000;
const BEFORE_S = NOW_S - 100;

const product = (id, name, price_minor, stock) => ({
  id,
  name,
  price_minor,
  currency: "EUR",
  stock,
});
const MUG = product(1, "Mug", 950, 5);
const PAN = product(2, "Pan", 2000, 10);

// A stored cart from [id, quantity] pairs.
const stored = (...lines) => ({ v: 1, changed: BEFORE_S, lines });

// products: the rows of the source. Set state.down to make the source fail.
function setup({ products = [MUG, PAN], maxLines = 50, source } = {}) {
  const state = { products, down: false, calls: [], logged: [] };
  const stub = {
    async findMany(ids) {
      state.calls.push(ids);
      if (state.down) throw new Error("SQLITE_ERROR: secret SQL");
      return state.products.filter((row) => ids.includes(row.id));
    },
  };
  const service = createCartService({
    source: source ?? stub,
    codec: createCartCodec({ maxLines, ttlDays: 30, now: () => NOW_S * 1000 }),
    maxLines,
    logger: { error: (...args) => state.logged.push(args) },
  });
  return { service, state };
}

module.exports = { NOW_S, BEFORE_S, MUG, PAN, product, stored, setup };
