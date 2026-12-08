// Seed job: write sample catalog data to the database in DB_PATH.
// Usage: node src/db/seed.js [--count N] [--categories N] [--reset | --if-empty]
const { parseArgs } = require("node:util");
const { loadConfig } = require("../config");
const { openDatabase } = require("./open");

const NAMES = ["Kitchen", "Gifts", "Garden", "Office", "Outdoor"];

function checkNumber(name, value, min) {
  if (!Number.isSafeInteger(value) || value < min) {
    throw new Error(`${name} must be a whole number of ${min} or more`);
  }
}

function insertCategories(db, total) {
  const insert = db.prepare(
    "INSERT INTO categories (slug, name) VALUES (?, ?)",
  );
  return Array.from({ length: total }, (_, i) => {
    const name = NAMES[i] || `Category ${i + 1}`;
    const slug = name.toLowerCase().replace(" ", "-");
    return insert.run(slug, name).lastInsertRowid;
  });
}

function insertProducts(db, total, categoryIds) {
  const product = db.prepare(
    `INSERT INTO products (name, description, price_minor, currency, stock)
     VALUES (?, ?, ?, 'EUR', ?)`,
  );
  const link = db.prepare(
    `INSERT OR IGNORE INTO product_categories (product_id, category_id)
     VALUES (?, ?)`,
  );
  for (let i = 0; i < total; i += 1) {
    const name = `Product ${String(i + 1).padStart(5, "0")}`;
    const price = 100 + ((i * 37) % 5000);
    const stock = 1 + ((i * 7) % 50);
    const id = product.run(
      name,
      `Sample text for ${name}.`,
      price,
      stock,
    ).lastInsertRowid;
    link.run(id, categoryIds[i % categoryIds.length]);
    // Each third product is also in the next category (REQ-12).
    if (i % 3 === 0) link.run(id, categoryIds[(i + 1) % categoryIds.length]);
  }
}

// reset: delete all catalog data first. Without it, existing data stays.
// ifEmpty: when the catalog has data, write nothing and return false (REQ-06).
// Returns true when the seed wrote the sample data.
function seed(
  db,
  { count = 45, categories = 5, reset = false, ifEmpty = false } = {},
) {
  checkNumber("count", count, 0);
  checkNumber("categories", categories, 1);
  if (reset && ifEmpty) {
    throw new Error("Use --if-empty and --reset alone, not together.");
  }
  // One transaction: the app sees the old data or the new data, not a part.
  return db.transaction(() => {
    if (reset) {
      db.exec(
        "DELETE FROM product_categories; DELETE FROM products; DELETE FROM categories;",
      );
    }
    const used = db
      .prepare(
        "SELECT EXISTS (SELECT 1 FROM products) OR EXISTS (SELECT 1 FROM categories)",
      )
      .pluck()
      .get();
    if (used && ifEmpty) return false;
    if (used) {
      throw new Error("The catalog has data. Use --reset to replace it.");
    }
    insertProducts(db, count, insertCategories(db, categories));
    return true;
  })();
}

function main(args) {
  const { values } = parseArgs({
    args,
    options: {
      count: { type: "string" },
      categories: { type: "string" },
      reset: { type: "boolean" },
      "if-empty": { type: "boolean" },
    },
  });
  const number = (text) => (text === undefined ? undefined : Number(text));
  const db = openDatabase(loadConfig().dbPath);
  try {
    const wrote = seed(db, {
      count: number(values.count),
      categories: number(values.categories),
      reset: values.reset,
      ifEmpty: values["if-empty"],
    });
    if (!wrote) console.log("Seed skipped: the catalog has data.");
  } finally {
    db.close();
  }
}

if (require.main === module) {
  try {
    main(process.argv.slice(2));
  } catch (err) {
    console.error(`Seed failed: ${err.message}`);
    process.exitCode = 1;
  }
}

module.exports = { seed };
