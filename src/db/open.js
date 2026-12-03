// Open the catalog database and make sure that the schema exists.
const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");

const SCHEMA = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");

// file: a path, or ":memory:" in tests.
function openDatabase(file) {
  const db = new Database(file);
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  return db;
}

module.exports = { openDatabase };
