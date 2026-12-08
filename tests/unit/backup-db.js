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

// P-01 adds the real orders table. This one has enough text to fill pages.
function addOrders(db, count) {
  db.exec(
    "CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY, note TEXT NOT NULL)",
  );
  const insert = db.prepare("INSERT INTO orders (note) VALUES (?)");
  for (let i = 0; i < count; i += 1) {
    insert.run(`${ORDER_MARKER}-${i} ${"x".repeat(2000)}`);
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
