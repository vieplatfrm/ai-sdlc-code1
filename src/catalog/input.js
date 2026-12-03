// Checks of request values before they reach the repository (TH-01, TH-04).
// A query value can be a string, a list or an object. Only one value passes.

const MAX_PAGE = 10000; // ADR-04
const SLUG = /^[a-z0-9-]{1,50}$/;

// A whole number of 1 or more, or undefined for any other value.
function positiveWholeNumber(value) {
  if (typeof value !== "string" && typeof value !== "number") return undefined;
  if (!/^\d+$/.test(String(value))) return undefined;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 1 ? number : undefined;
}

// No value means page 1.
function parsePage(value = 1) {
  const page = positiveWholeNumber(value);
  return page <= MAX_PAGE ? page : undefined;
}

function isSlug(value) {
  return typeof value === "string" && SLUG.test(value);
}

module.exports = { parsePage, parseProductId: positiveWholeNumber, isSlug };
