// Open the catalog database and make sure that the schema exists.
const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");

const SCHEMA = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");

// CREATE TABLE IF NOT EXISTS does not change a table that exists.
function addStockColumn(db) {
  const columns = db.pragma("table_info(products)");
  if (columns.some((column) => column.name === "stock")) return;
  db.exec(
    `ALTER TABLE products
     ADD COLUMN stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0)`,
  );
}

// file: a path, or ":memory:" in tests.
function openDatabase(file) {
  const db = new Database(file);
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  // The write lock stops the app and the seed job adding the column together.
  db.transaction(addStockColumn).immediate(db);
  return db;
}

module.exports = { openDatabase };
