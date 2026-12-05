// The cart rules (PBI #2 Scenarios view). No HTTP code here.
// Results hold the shown fields only. Prices and stock come from the source
// on each call, never from the browser (TH-02). The service only reads (TH-09).
const { formatPrice } = require("../catalog/price");
const { parseProductId } = require("../catalog/input");
const { parseAddQuantity, parseSetQuantity } = require("./input");

const CURRENCY = "EUR"; // BR-03: all products use one currency.
const EMPTY = "Your cart is empty";
const GONE = "Product not available";
const NO_SOURCE = "Prices and stock are not available";
const NOT_FOUND = "Product not found";
const FULL = "Cart is full";
const NOT_CHANGED = "Cart not changed. Try again";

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
function createCartService({ source, codec, maxLines, logger = console }) {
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

  const idsOf = (lines) => lines.map(({ id }) => id);

  const reject = (status, message, current, products) =>
    answer(status, current, products, { message });

  function accept(current, products, lines) {
    return answer("ok", current, products, { lines, cart: codec.write(lines) });
  }

  // The checks that an add and a set share, after the input checks.
  function checkStock(current, products, product, quantity, missing) {
    if (!products) {
      return reject("unavailable", NOT_CHANGED, current, products);
    }
    if (!product) return reject("not_found", missing, current, products);
    if (quantity > product.stock) {
      const message = onlyAvailable(product.stock);
      return reject("stock", message, current, products);
    }
    return undefined;
  }

  // A removal needs no source answer, so it works during a failure (ADR-04).
  async function removeLine(current, id) {
    const lines = current.lines.filter((entry) => entry.id !== id);
    const products = await lookUp(idsOf(lines));
    // No line removed is no change, so `changed` stays (REQ-05).
    let cart;
    if (lines.length < current.lines.length) cart = codec.write(lines);
    else if (!current.clear) cart = codec.write(lines, current.changed);
    const message = products ? undefined : NO_SOURCE;
    return answer("ok", current, products, { message, lines, cart });
  }

  return {
    // cart: the raw stored cart of the request, here and below.
    // productId and quantity: the raw request values.
    async view({ cart }) {
      const current = readCart(cart);
      const products = await lookUp(idsOf(current.lines));
      if (!products) {
        return answer("ok", current, products, { message: NO_SOURCE });
      }
      // A view is not a change, so `changed` stays (REQ-05).
      const same = current.clear
        ? undefined
        : codec.write(current.lines, current.changed);
      return answer("ok", current, products, { cart: same });
    },

    async add({ cart, productId, quantity }) {
      const current = readCart(cart);
      const id = parseProductId(productId);
      const line = current.lines.find((entry) => entry.id === id);
      const input = parseAddQuantity(quantity);
      const full = !line && current.lines.length >= maxLines;
      const ids = idsOf(current.lines);
      if (!line && !full && !input.error && id !== undefined) ids.push(id);
      const products = await lookUp(ids);

      if (input.error) {
        return reject("invalid", input.error, current, products);
      }
      if (id === undefined) {
        return reject("not_found", NOT_FOUND, current, products);
      }
      if (full) return reject("full", FULL, current, products);

      const next = { id, quantity: (line?.quantity ?? 0) + input.quantity };
      const product = products?.get(id);
      const refused = checkStock(
        current,
        products,
        product,
        next.quantity,
        NOT_FOUND,
      );
      if (refused) return refused;
      const lines = line
        ? current.lines.map((entry) => (entry === line ? next : entry))
        : [...current.lines, next];
      return accept(current, products, lines);
    },

    async setQuantity({ cart, productId, quantity }) {
      const current = readCart(cart);
      const id = parseProductId(productId);
      const line = current.lines.find((entry) => entry.id === id);
      const input = parseSetQuantity(quantity, { inCart: Boolean(line) });
      // The check allows 0 only for a line in the cart (REQ-23).
      if (input.quantity === 0) return removeLine(current, id);
      const products = await lookUp(idsOf(current.lines));

      if (input.error) {
        return reject("invalid", input.error, current, products);
      }
      if (!line) return reject("not_found", NOT_FOUND, current, products);
      const refused = checkStock(
        current,
        products,
        products?.get(id),
        input.quantity,
        GONE,
      );
      if (refused) return refused;
      const next = { id, quantity: input.quantity };
      const lines = current.lines.map((entry) =>
        entry === line ? next : entry,
      );
      return accept(current, products, lines);
    },

    async remove({ cart, productId }) {
      return removeLine(readCart(cart), parseProductId(productId));
    },
  };
}

module.exports = { createCartService };
