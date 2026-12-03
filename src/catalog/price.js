// A price as text with 2 decimals and the currency code: "9.50 EUR" (REQ-16).
// Whole number arithmetic only, so there is no rounding error.
function formatPrice(minor, currency) {
  const units = Math.floor(minor / 100);
  const cents = String(minor % 100).padStart(2, "0");
  return `${units}.${cents} ${currency}`;
}

module.exports = { formatPrice };
