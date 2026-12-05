// The check of the quantity text that the shopper gives (REQ-08).
// A result is { quantity } or { error }. The service checks the stock.

const QUANTITY_MESSAGE = "Enter a whole number of 1 or more";

// A very long number loses precision, but it stays above any stock.
function parseQuantity(value, min) {
  if (typeof value === "string" && /^\d+$/.test(value)) {
    const quantity = Number(value);
    if (quantity >= min) return { quantity };
  }
  return { error: QUANTITY_MESSAGE };
}

// No field or an empty field is "no quantity": add 1 (REQ-01).
function parseAddQuantity(value) {
  if (value === undefined || value === "") return { quantity: 1 };
  return parseQuantity(value, 1);
}

// inCart: true when the cart has the line. Then 0 removes it (REQ-23).
function parseSetQuantity(value, { inCart }) {
  return parseQuantity(value, inCart ? 0 : 1);
}

module.exports = { QUANTITY_MESSAGE, parseAddQuantity, parseSetQuantity };
