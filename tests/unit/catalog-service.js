// A catalog service on SQLite `:memory:`, and one that records repository calls.
const { createCatalogRepository } = require("../../src/catalog/repository");
const { createCatalogService } = require("../../src/catalog/service");
const { catalogDb, addCategory } = require("./catalog-db");

function serviceWith(products, pageSize = 20, emptyCategories = []) {
  const db = catalogDb(products);
  for (const name of emptyCategories) addCategory(db, name);
  const repository = createCatalogRepository(db);
  return createCatalogService({ repository, pageSize });
}

function spyService() {
  const calls = [];
  const record = (name, result) => () => {
    calls.push(name);
    return result;
  };
  const repository = {
    countProducts: record("countProducts", 0),
    listProducts: record("listProducts", []),
    findProduct: record("findProduct", undefined),
    listCategories: record("listCategories", []),
  };
  const service = createCatalogService({ repository, pageSize: 20 });
  return { service, calls };
}

// "Item 001", "Item 002": the name order is the number order.
function numbered(total, extra = {}) {
  return Array.from({ length: total }, (_, i) => ({
    ...extra,
    name: `Item ${String(i + 1).padStart(3, "0")}`,
  }));
}

module.exports = { serviceWith, spyService, numbered };
