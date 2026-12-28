// Money text for the order page (PBI #57, REQ-02, REQ-03). Integer math only.
function formatMinor(minor, currency) {
  if (currency !== "EUR") throw new Error("Unsupported currency");
  if (!Number.isSafeInteger(minor) || minor < 0) throw new Error("Bad amount");
  const cents = String(minor % 100).padStart(2, "0");
  return `${Math.floor(minor / 100)}.${cents} ${currency}`;
}

module.exports = { formatMinor };
