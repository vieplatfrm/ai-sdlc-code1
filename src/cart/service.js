// The cart rules (PBI #2 Scenarios view). No HTTP code here.
// Results hold the shown fields only. Prices and stock come from the source
// on each call, never from the browser (TH-02). The service only reads (TH-09).
const { formatPrice } = require("../catalog/price");

const CURRENCY = "EUR"; // BR-03: all products use one currency.
const EMPTY = "Your cart is empty";
const GONE = "Product not available";
const NO_SOURCE = "Prices and stock are not available";

const onlyAvailable = (stock) => `Only ${stock} available`;

function showLine({ id, quantity }, product) {
  if (!product) return { id, quantity, message: GONE };
  const { name, price_minor, currency, stock } = product;
  const line = {
    id,
    name,
    unitPrice: formatPrice(price_minor, currency),
    quantity,
    lineTotal: formatPrice(price_minor * quantity, currency),
  };
  if (quantity > stock) {
    // The line keeps its quantity and stays in the total (BR-04).
    Object.assign(line, {
      flagged: true,
      available: stock,
      message: onlyAvailable(stock),
    });
  }
  return line;
}

// products: a Map of ID to source row, or undefined when the source failed.
function showCart(lines, products) {
  const result = {};
  if (lines.length === 0) result.emptyMessage = EMPTY;
  if (!products) {
    result.lines = lines.map(({ id, quantity }) => ({ id, quantity }));
    return result;
  }
  let total = 0;
  let currency = CURRENCY;
  for (const { id, quantity } of lines) {
    const product = products.get(id);
    if (!product) continue;
    total += product.price_minor * quantity;
    currency = product.currency;
  }
  result.lines = lines.map((line) => showLine(line, products.get(line.id)));
  result.total = formatPrice(total, currency);
  return result;
}

// source: findMany(ids) of the product source. codec: the cart codec.
function createCartService({ source, codec, logger = console }) {
  // One source call for each request, or none for no IDs. undefined: failed.
  async function lookUp(ids) {
    if (ids.length === 0) return new Map();
    try {
      const rows = await source.findMany(ids);
      return new Map(rows.map((row) => [row.id, row]));
    } catch (err) {
      logger.error("Cart product source failed", err); // TH-08
      return undefined;
    }
  }

  // A bad or old cart is empty, and the browser must clear its store.
  function readCart(value) {
    const { status, changed, lines } = codec.read(value);
    return { changed, lines, clear: status !== "ok" };
  }

  // cart: the new stored cart. Leave it out to keep the browser store.
  function answer(status, current, products, { message, lines, cart } = {}) {
    const result = { status, ...showCart(lines ?? current.lines, products) };
    if (message) result.message = message;
    if (cart) result.cart = cart;
    else if (current.clear) result.clear = true;
    return result;
  }

  return {
    // cart: the raw stored cart of the request, here and below.
    async view({ cart }) {
      const current = readCart(cart);
      const products = await lookUp(current.lines.map(({ id }) => id));
      if (!products) {
        return answer("ok", current, products, { message: NO_SOURCE });
      }
      // A view is not a change, so `changed` stays (REQ-05).
      const same = current.clear
        ? undefined
        : codec.write(current.lines, current.changed);
      return answer("ok", current, products, { cart: same });
    },
  };
}

module.exports = { createCartService };
