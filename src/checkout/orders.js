// The order store of the checkout (PBI #55, T-03).
// placeOrder runs in one immediate transaction: one writer at a time makes two
// competing orders safe (REQ-10). Any error rolls back and is thrown (REQ-15).
// A price or total from the client is not an input: the store reads the database.
const { newReference } = require("./reference");

function checkLines(lines) {
  if (!Array.isArray(lines) || lines.length === 0) {
    throw new RangeError("An order needs at least one line");
  }
  // Lines of the same product add up, so the stock check sees the sum.
  const wanted = new Map();
  for (const line of lines) {
    const id = line?.productId;
    const quantity = line?.quantity;
    if (!Number.isSafeInteger(id) || !Number.isSafeInteger(quantity)) {
      throw new RangeError("A line needs an integer product and quantity");
    }
    if (quantity < 1) throw new RangeError("A quantity is 1 or more");
    wanted.set(id, (wanted.get(id) ?? 0) + quantity);
  }
  return wanted;
}

function existingOrder(db, token) {
  const row = db
    .prepare(
      `SELECT reference, total_minor, currency
       FROM orders WHERE checkout_token = ?`,
    )
    .get(token);
  if (!row) return null;
  return {
    status: "placed",
    repeated: true,
    reference: row.reference,
    totalMinor: row.total_minor,
    currency: row.currency,
  };
}

function writeOrder(db, data, wanted) {
  const repeat = existingOrder(db, data.token);
  if (repeat) return repeat;

  const readProduct = db.prepare(
    "SELECT id, name, price_minor, currency, stock FROM products WHERE id = ?",
  );
  const products = new Map();
  const gone = [];
  for (const id of wanted.keys()) {
    const product = readProduct.get(id);
    if (product) products.set(id, product);
    else gone.push(id);
  }
  if (gone.length > 0) return { status: "gone", productIds: gone };

  const short = [];
  for (const [id, quantity] of wanted) {
    const { stock } = products.get(id);
    if (quantity > stock) short.push({ productId: id, available: stock });
  }
  if (short.length > 0) return { status: "stock", lines: short };

  let totalMinor = 0;
  for (const [id, quantity] of wanted) {
    totalMinor += products.get(id).price_minor * quantity;
  }
  const currency = products.get(wanted.keys().next().value).currency;
  if (data.seenTotal !== undefined && data.seenTotal !== totalMinor) {
    return { status: "price_changed", totalMinor, currency };
  }

  const reduce = db.prepare(
    "UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?",
  );
  for (const [id, quantity] of wanted) {
    if (reduce.run(quantity, id, quantity).changes !== 1) {
      // Not reachable in one transaction. Fail closed and roll back.
      throw new Error("Stock changed during the order");
    }
  }

  const reference = newReference();
  const d = data.delivery;
  const orderId = db
    .prepare(
      `INSERT INTO orders (reference, checkout_token, created_at, total_minor,
         currency, full_name, street, city, postal_code, country)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      reference,
      data.token,
      data.now ?? Math.floor(Date.now() / 1000),
      totalMinor,
      currency,
      d.fullName,
      d.street,
      d.city,
      d.postalCode,
      d.country,
    ).lastInsertRowid;
  const addLine = db.prepare(
    `INSERT INTO order_lines (order_id, product_id, name, unit_minor, quantity)
     VALUES (?, ?, ?, ?, ?)`,
  );
  for (const [id, quantity] of wanted) {
    const product = products.get(id);
    addLine.run(orderId, id, product.name, product.price_minor, quantity);
  }
  return { status: "placed", orderId, reference, totalMinor, currency };
}

// data: { lines: [{ productId, quantity }], delivery, token, seenTotal?, now? }
// delivery is the result of parseDelivery. now is epoch seconds (tests only).
// Results: placed, gone, stock, price_changed. Other errors are thrown.
function placeOrder(db, data) {
  const wanted = checkLines(data.lines);
  return db.transaction(writeOrder).immediate(db, data, wanted);
}

// Deletes each order made at cutoff or before, with its lines (REQ-16).
// cutoff: epoch seconds. Stock is not added back (BR-03). Gives the count.
function deleteOlderThan(db, cutoff) {
  return db.prepare("DELETE FROM orders WHERE created_at <= ?").run(cutoff)
    .changes;
}

module.exports = { placeOrder, deleteOlderThan };
