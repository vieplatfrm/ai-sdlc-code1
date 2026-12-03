const test = require("node:test");
const assert = require("node:assert/strict");
const { createCatalogRepository } = require("../../src/catalog/repository");
const { catalogDb, addCategory } = require("./catalog-db");
const kitchen = require("../fixtures/catalog-kitchen.json");
const fortyFive = require("../fixtures/catalog-45.json");

function repositoryWith(products) {
  return createCatalogRepository(catalogDb(products));
}

function names(rows) {
  return rows.map((row) => row.name);
}

const all = { limit: 20, offset: 0 };

test("TC-06 REQ-03: products sort by name", () => {
  const repo = repositoryWith(
    ["Cup", "Apron", "Bowl"].map((name) => ({ name })),
  );
  assert.deepEqual(names(repo.listProducts(all)), ["Apron", "Bowl", "Cup"]);
});

test("TC-07 REQ-03: sort ignores case, then uses the id", () => {
  const repo = repositoryWith(
    ["Banana", "cherry", "apple", "Cherry"].map((name) => ({ name })),
  );
  const rows = repo.listProducts(all);
  assert.deepEqual(names(rows), ["apple", "Banana", "cherry", "Cherry"]);
  assert.ok(rows[2].id < rows[3].id);
});

test("TC-08 REQ-01 REQ-03: each product is on exactly one page", () => {
  const repo = repositoryWith(fortyFive.products);
  const pages = [0, 20, 40].map((offset) =>
    repo.listProducts({ limit: 20, offset }),
  );
  assert.deepEqual(
    pages.map((page) => page.length),
    [20, 20, 5],
  );
  assert.equal(new Set(pages.flat().map((row) => row.id)).size, 45);
  assert.equal(repo.countProducts(), 45);
});

test("TC-21 REQ-10: only categories with products are listed", () => {
  const db = catalogDb(kitchen.products.slice(0, 3));
  addCategory(db, "Garden");
  const categories = createCatalogRepository(db).listCategories();
  assert.deepEqual(categories, [
    { slug: "gifts", name: "Gifts" },
    { slug: "kitchen", name: "Kitchen" },
  ]);
});

test("TC-22 REQ-11: the filter gives only the chosen category", () => {
  const repo = repositoryWith(kitchen.products);
  const rows = repo.listProducts({ ...all, category: "kitchen" });
  assert.deepEqual(names(rows), ["Blue mug", "Pan", "Plain cup"]);
  assert.equal(repo.countProducts({ category: "kitchen" }), 3);
});

for (const category of ["kitchen", "gifts"]) {
  test(`TC-24 REQ-12: "Blue mug" is 1 time in "${category}"`, () => {
    const repo = repositoryWith(kitchen.products);
    const rows = repo.listProducts({ ...all, category });
    assert.equal(names(rows).filter((name) => name === "Blue mug").length, 1);
  });
}

test("REQ-11: the filtered list uses the sort order and the pages", () => {
  const repo = repositoryWith([...fortyFive.products].reverse());
  const rows = repo.listProducts({
    category: "kitchen",
    limit: 20,
    offset: 20,
  });
  assert.equal(rows[0].name, "Product 21");
  assert.equal(rows.at(-1).name, "Product 40");
});

test("REQ-11 TH-01: SQL text or an empty slug matches no product", () => {
  const repo = repositoryWith(kitchen.products);
  for (const category of ["' OR 1=1 --", "x'; DROP TABLE products; --", ""]) {
    assert.deepEqual(repo.listProducts({ ...all, category }), []);
    assert.equal(repo.countProducts({ category }), 0);
  }
  assert.equal(repo.findProduct("1 OR 1=1"), undefined);
  assert.equal(repo.countProducts(), 4);
});

test("REQ-01: a list row has the list columns only", () => {
  const repo = repositoryWith(kitchen.products);
  const [row] = repo.listProducts(all);
  assert.deepEqual(Object.keys(row), [
    "id",
    "name",
    "price_minor",
    "currency",
    "image_path",
  ]);
});

test("REQ-12: one product has all its categories", () => {
  const repo = repositoryWith(kitchen.products);
  const [first] = repo.listProducts(all);
  const product = repo.findProduct(first.id);
  assert.equal(product.name, "Blue mug");
  assert.equal(product.description, "");
  assert.deepEqual(
    product.categories.map((category) => category.name),
    ["Gifts", "Kitchen"],
  );
  assert.equal(repo.findProduct(999), undefined);
});
