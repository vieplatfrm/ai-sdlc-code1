// Test data on SQLite `:memory:`. The category slug is the name in lower case.
const { openDatabase } = require("../../src/db/open");

function addCategory(db, name) {
  const slug = name.toLowerCase();
  db.prepare("INSERT OR IGNORE INTO categories (slug, name) VALUES (?, ?)").run(
    slug,
    name,
  );
  return db.prepare("SELECT id FROM categories WHERE slug = ?").get(slug).id;
}

function addProduct(db, product) {
  const { lastInsertRowid } = db
    .prepare(
      `INSERT INTO products (name, description, price_minor, currency, image_path, stock)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .run(
      product.name,
      product.description || "",
      product.priceMinor || 100,
      "EUR",
      product.imagePath || null,
      product.stock || 0,
    );
  for (const category of product.categories || []) {
    db.prepare(
      "INSERT INTO product_categories (product_id, category_id) VALUES (?, ?)",
    ).run(lastInsertRowid, addCategory(db, category));
  }
  return Number(lastInsertRowid);
}

function catalogDb(products = []) {
  const db = openDatabase(":memory:");
  for (const product of products) addProduct(db, product);
  return db;
}

module.exports = { catalogDb, addCategory, addProduct };
