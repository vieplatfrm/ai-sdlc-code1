// Test helpers for the backup job (PBI 62 T-04): temp folders and a catalog with orders.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { openDatabase } = require("../../src/db/open");
const { seed } = require("../../src/db/seed");

const ORDER_MARKER = "ORDER-MARKER-62";

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shoplite-backup-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

// Real orders (PBI #55 schema). The street has enough text to fill pages.
function addOrders(db, count) {
  const insert = db.prepare(
    `INSERT INTO orders (reference, checkout_token, created_at, total_minor,
       currency, full_name, street, city, postal_code, country)
     VALUES (?, ?, 1000, 1900, 'EUR', 'Ann', ?, 'Paris', '75001', 'France')`,
  );
  const line = db.prepare(
    "INSERT INTO order_lines (order_id, product_id, name, unit_minor, quantity) VALUES (?, 1, 'Mug', 950, 2)",
  );
  for (let i = 0; i < count; i += 1) {
    const street = `${ORDER_MARKER}-${i} ${"x".repeat(80)}`;
    const info = insert.run(`ref-${i}`, `token-${i}`, street);
    line.run(info.lastInsertRowid);
  }
}

function makeCatalog(file, { products = 5, orders = 2 } = {}) {
  const db = openDatabase(file);
  seed(db, { count: products, categories: 2 });
  if (orders !== null) addOrders(db, orders);
  db.close();
  return file;
}

function backupFiles(dir) {
  return fs
    .readdirSync(dir)
    .filter((name) => /^shoplite-\d{4}-\d{2}-\d{2}\.db$/.test(name))
    .sort();
}

module.exports = { ORDER_MARKER, tempDir, makeCatalog, backupFiles };
