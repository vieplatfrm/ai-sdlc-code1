// The order read (PBI #57, T-02, REQ-02 to REQ-05, REQ-08, REQ-09).
// Only SELECT statements. The queries name their columns and never name a
// delivery column (TH-05). The reference is a bound parameter (TH-01).
// One read transaction gives a whole order or nothing.

function readOrder(db, reference) {
  const order = db
    .prepare(
      `SELECT id, reference, total_minor, currency, payment_state
       FROM orders WHERE reference = ?`,
    )
    .get(reference);
  if (!order) return null;
  const lines = db
    .prepare(
      `SELECT name, unit_minor, quantity
       FROM order_lines WHERE order_id = ? ORDER BY rowid`,
    )
    .all(order.id);
  return {
    reference: order.reference,
    totalMinor: order.total_minor,
    currency: order.currency,
    paymentState: order.payment_state,
    lines: lines.map((line) => ({
      name: line.name,
      unitMinor: line.unit_minor,
      quantity: line.quantity,
      lineMinor: line.unit_minor * line.quantity,
    })),
  };
}

// Returns the order with its lines, or null when no row has the reference.
function readOrderByReference(db, reference) {
  return db.transaction(readOrder)(db, reference);
}

module.exports = { readOrderByReference };
