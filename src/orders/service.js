// The order view rules (PBI #57, T-03, REQ-04, REQ-06, REQ-07, REQ-09).
// No HTTP code here. A bad shape never reaches the database (TH-01, TH-09).
// An unknown payment state gives 503 (ADR-10). The log never holds the
// reference or order data (TH-07).
const { isReference } = require("./reference");
const { readOrderByReference } = require("./repository");

// Same values as the CHECK of payment_state in src/db/schema.sql (ADR-10).
const PAYMENT_STATES = Object.freeze(["unpaid", "paid", "failed"]);

const NOT_FOUND = Object.freeze({ status: 404 });
const UNAVAILABLE = Object.freeze({ status: 503 });

// Returns {status: 200, order}, {status: 404} or {status: 503}.
function viewOrder(
  { db, readOrder = readOrderByReference, log = console.error },
  { reference },
) {
  if (!isReference(reference)) return NOT_FOUND;
  let order;
  try {
    order = readOrder(db, reference);
  } catch {
    log("order read failed");
    return UNAVAILABLE;
  }
  if (!order) return NOT_FOUND;
  if (!PAYMENT_STATES.includes(order.paymentState)) {
    log("order has an unknown payment state");
    return UNAVAILABLE;
  }
  return { status: 200, order };
}

module.exports = { viewOrder, PAYMENT_STATES };
