// The cart store of the browser (ADR-01). It is an ES module with no state.
// The caller gives the storage, and reads it just before each use (REQ-21).
// The server does the full check of the cart (TH-01).

export const KEY = "shoplite.cart";
const VERSION = 1;
const DAY_S = 86400;

const isCart = (value) =>
  value?.v === VERSION &&
  Number.isSafeInteger(value.changed) &&
  Array.isArray(value.lines) &&
  value.lines.every(Array.isArray);

// Only the product IDs and quantities go to the store (ADR-01).
const toStored = ({ changed, lines }) => ({
  v: VERSION,
  changed,
  lines: lines.map(([id, quantity]) => [id, quantity]),
});

function parse(text) {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function clearCart(storage) {
  storage.removeItem(KEY);
}

// cart: the value of data-cart in a success answer.
export function writeCart(storage, cart) {
  storage.setItem(KEY, JSON.stringify(toStored(cart)));
}

// Always gives a cart that a request can send. A bad or old value is cleared.
// now: milliseconds since 1970. changed: seconds since 1970.
export function readCart(storage, { ttlDays, now = Date.now }) {
  const nowS = Math.floor(now() / 1000);
  const text = storage.getItem(KEY);
  if (text !== null) {
    const value = parse(text);
    // An age of exactly ttlDays is old (REQ-05).
    if (isCart(value) && nowS - value.changed < ttlDays * DAY_S) {
      return toStored(value);
    }
    clearCart(storage);
  }
  return { v: VERSION, changed: nowS, lines: [] };
}
