// The only module that reads the catalog with SQL (ADR-01).
// Values go to SQLite as bound parameters only (TH-01).
// The caller checks limit and offset. SQLite reads a negative limit as no limit.

const LIST_COLUMNS = "p.id, p.name, p.price_minor, p.currency, p.image_path";
// The id breaks ties, so each product is on exactly one page (REQ-03).
const SORT = "ORDER BY p.name COLLATE NOCASE, p.id";
const PAGE = "LIMIT @limit OFFSET @offset";
const IN_CATEGORY = `FROM categories c
  JOIN product_categories pc ON pc.category_id = c.id
  JOIN products p ON p.id = pc.product_id
  WHERE c.slug = @category`;

function createCatalogRepository(db) {
  const countAll = db.prepare("SELECT COUNT(*) FROM products").pluck();
  const countIn = db.prepare(`SELECT COUNT(*) ${IN_CATEGORY}`).pluck();
  const listAll = db.prepare(
    `SELECT ${LIST_COLUMNS} FROM products p ${SORT} ${PAGE}`,
  );
  const listIn = db.prepare(
    `SELECT ${LIST_COLUMNS} ${IN_CATEGORY} ${SORT} ${PAGE}`,
  );
  const productById = db.prepare(
    `SELECT ${LIST_COLUMNS}, p.description FROM products p WHERE p.id = ?`,
  );
  const categoriesOf = db.prepare(
    `SELECT c.slug, c.name FROM product_categories pc
     JOIN categories c ON c.id = pc.category_id
     WHERE pc.product_id = ?
     ORDER BY c.name COLLATE NOCASE, c.id`,
  );
  const usedCategories = db.prepare(
    `SELECT c.slug, c.name FROM categories c
     WHERE EXISTS (SELECT 1 FROM product_categories pc WHERE pc.category_id = c.id)
     ORDER BY c.name COLLATE NOCASE, c.id`,
  );

  // One bound JSON list keeps one statement for any number of IDs.
  const stockOf = db.prepare(
    `SELECT id, name, price_minor, currency, stock FROM products
     WHERE id IN (SELECT value FROM json_each(?))`,
  );

  return {
    // category: a slug. Leave it undefined for all products.
    countProducts({ category } = {}) {
      return category === undefined
        ? countAll.get()
        : countIn.get({ category });
    },

    listProducts({ category, limit, offset }) {
      return category === undefined
        ? listAll.all({ limit, offset })
        : listIn.all({ category, limit, offset });
    },

    findProduct(id) {
      const product = productById.get(id);
      if (!product) return undefined;
      return { ...product, categories: categoriesOf.all(id) };
    },

    // For the cart (PBI #2 ADR-02). Call it with no cache (BR-06).
    // ids: product IDs that the caller checked. Missing IDs give no row.
    findStock(ids) {
      return stockOf.all(JSON.stringify(ids));
    },

    // Only categories with 1 or more products (REQ-10).
    listCategories() {
      return usedCategories.all();
    },
  };
}

module.exports = { createCatalogRepository };
