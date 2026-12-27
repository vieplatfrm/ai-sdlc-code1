// The checkout rules (PBI #55, T-04). No HTTP code here.
// Prices and stock come from the store on each call. A price or total of the
// browser is not read (TH-03). seenTotal only starts a recheck (REQ-12).
// The log holds the event only, never a delivery detail (TH-06).
const { formatPrice } = require("../catalog/price");

const CURRENCY = "EUR";
const EMPTY = "Your cart is empty";
const GONE = "Product not available";
const PRICES_CHANGED = "Prices changed. Review your cart";
const NOT_PLACED = "Order not placed. Try again";
const NO_SOURCE = "Prices and stock are not available";

const onlyAvailable = (stock) => `Only ${stock} available`;

const isId = (value) => Number.isSafeInteger(value) && value >= 1;

// Keeps the two known fields of each line. Gives undefined for a bad line.
function readLines(cart) {
  if (!Array.isArray(cart)) return [];
  const lines = [];
  for (const line of cart) {
    if (!isId(line?.productId) || !isId(line?.quantity)) return undefined;
    lines.push({ productId: line.productId, quantity: line.quantity });
  }
  return lines;
}

function showLine({ productId, quantity }, product) {
  if (!product) return { productId, quantity, message: GONE };
  const { name, price_minor: price, currency, stock } = product;
  const line = {
    productId,
    name,
    unitPrice: formatPrice(price, currency),
    quantity,
    lineTotal: formatPrice(price * quantity, currency),
  };
  if (quantity > stock) {
    Object.assign(line, { available: stock, message: onlyAvailable(stock) });
  }
  return line;
}

// store: findMany(ids) gives rows. placeOrder(data) gives a result or throws.
function createCheckoutService({ store, logger = console }) {
  const empty = () => ({ status: "empty", message: EMPTY, canPlace: false });

  const failed = (message) => ({ status: "error", message, canPlace: false });

  return {
    // cart: the lines [{ productId, quantity }] of the request body.
    async view({ cart }) {
      const lines = readLines(cart);
      if (!lines || lines.length === 0) return empty();
      let rows;
      try {
        rows = await store.findMany(lines.map((line) => line.productId));
      } catch (err) {
        logger.error("Checkout view failed", err.name); // TH-09
        return failed(NO_SOURCE);
      }
      const products = new Map(rows.map((row) => [row.id, row]));
      const shown = lines.map((line) =>
        showLine(line, products.get(line.productId)),
      );
      let totalMinor = 0;
      let currency = CURRENCY;
      for (const { productId, quantity } of lines) {
        const product = products.get(productId);
        if (!product) continue;
        totalMinor += product.price_minor * quantity;
        currency = product.currency;
      }
      return {
        status: "ok",
        lines: shown,
        totalMinor,
        total: formatPrice(totalMinor, currency),
        canPlace: shown.every((line) => !line.message),
      };
    },

    // delivery: the result of parseDelivery. token: the checkout token.
    // seenTotal: the total in minor units that the shopper saw.
    async place({ cart, delivery, token, seenTotal }) {
      const lines = readLines(cart);
      if (lines && lines.length === 0) return empty();
      if (!lines) return failed(NOT_PLACED);
      let result;
      try {
        result = await store.placeOrder({ lines, delivery, token, seenTotal });
      } catch (err) {
        logger.error("Checkout placement failed", err.name); // TH-06, TH-09
        return failed(NOT_PLACED);
      }
      const money = (minor) => formatPrice(minor, result.currency);
      switch (result.status) {
        case "placed":
          // The log holds the internal ID and the event only (TH-06, TH-10).
          if (!result.repeated) {
            logger.info?.("Order placed", {
              orderId: Number(result.orderId),
              at: new Date().toISOString(),
            });
          }
          return {
            status: "placed",
            repeated: result.repeated === true,
            reference: result.reference,
            totalMinor: result.totalMinor,
            total: money(result.totalMinor),
          };
        case "gone":
          return {
            status: "gone",
            message: GONE,
            productIds: result.productIds,
          };
        case "stock":
          return {
            status: "stock",
            lines: result.lines.map(({ productId, available }) => ({
              productId,
              available,
              message: onlyAvailable(available),
            })),
          };
        case "price_changed":
          return {
            status: "price_changed",
            message: PRICES_CHANGED,
            totalMinor: result.totalMinor,
            total: money(result.totalMinor),
          };
        default:
          logger.error("Checkout store gave an unknown result");
          return failed(NOT_PLACED);
      }
    },
  };
}

module.exports = { createCheckoutService };
