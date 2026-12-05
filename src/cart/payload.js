// The codec of the stored cart {v, changed, lines: [[id, quantity]]} (ADR-01).
// The cart in a request body is not trusted (TH-01). The codec reads only
// these fields, so a price or stock value of the browser has no use (TH-02).

const VERSION = 1;
const DAY_S = 86400;

const isPositive = (value) => Number.isSafeInteger(value) && value >= 1;

const isLine = (line) =>
  Array.isArray(line) && line.length === 2 && line.every(isPositive);

function isCart(value, maxLines) {
  if (value === null || typeof value !== "object") return false;
  const { v, changed, lines } = value;
  if (v !== VERSION || !Number.isSafeInteger(changed) || changed < 0) {
    return false;
  }
  // The length check comes first, so a long list costs no more work.
  if (!Array.isArray(lines) || lines.length > maxLines) return false;
  if (!lines.every(isLine)) return false;
  return new Set(lines.map(([id]) => id)).size === lines.length;
}

const emptyCart = (status) => ({ status, changed: undefined, lines: [] });

// now: milliseconds since 1970. changed: seconds since 1970.
function createCartCodec({ maxLines, ttlDays, now = Date.now }) {
  const nowS = () => Math.floor(now() / 1000);

  return {
    // status: "ok", "bad" (TH-01) or "old" (REQ-05).
    read(value) {
      if (!isCart(value, maxLines)) return emptyCart("bad");
      if (nowS() - value.changed >= ttlDays * DAY_S) return emptyCart("old");
      return {
        status: "ok",
        changed: value.changed,
        lines: value.lines.map(([id, quantity]) => ({ id, quantity })),
      };
    },

    // The stored cart. A change takes the server time. A view gives the old
    // time, so the 30 days do not start again (REQ-05).
    write(lines, changed = nowS()) {
      return {
        v: VERSION,
        changed,
        lines: lines.map(({ id, quantity }) => [id, quantity]),
      };
    },
  };
}

module.exports = { createCartCodec };
