const test = require("node:test");
const assert = require("node:assert/strict");
const { serviceWith, spyService, numbered } = require("./catalog-service");
const kitchen = require("../fixtures/catalog-kitchen.json");
const fortyFive = require("../fixtures/catalog-45.json");

const PAGE_NOT_FOUND = { status: "not_found", message: "Page not found" };
const EMPTY_CATEGORY = {
  status: "ok",
  page: 1,
  totalPages: 1,
  products: [],
  message: "No products in this category",
};

for (const [total, shown] of [
  [5, 5],
  [20, 20],
  [45, 20],
]) {
  test(`TC-01 REQ-01: page 1 of ${total} products has ${shown}`, () => {
    const result = serviceWith(numbered(total)).listProducts();
    assert.equal(result.products.length, shown);
  });
}

test("TC-01 REQ-01 REQ-03: page 3 of 45 has the last 5 in name order", () => {
  const service = serviceWith([...fortyFive.products].reverse());
  const result = service.listProducts({ page: "3" });
  assert.deepEqual(
    result.products.map((product) => product.name),
    [41, 42, 43, 44, 45].map((n) => `Product ${n}`),
  );
});

test("TC-03 REQ-01: page size 5 gives 3 pages for 12 products", () => {
  const service = serviceWith(numbered(12), 5);
  const pages = [1, 2, 3].map((page) => service.listProducts({ page }));
  assert.deepEqual(
    pages.map((result) => [result.products.length, result.totalPages]),
    [
      [5, 3],
      [5, 3],
      [2, 3],
    ],
  );
});

for (const [total, totalPages] of [
  [0, 1],
  [1, 1],
  [20, 1],
  [21, 2],
  [45, 3],
]) {
  test(`TC-09 REQ-04: ${total} products make ${totalPages} pages`, () => {
    const result = serviceWith(numbered(total)).listProducts();
    assert.equal(result.page, 1);
    assert.equal(result.totalPages, totalPages);
  });
}

test("TC-11 REQ-05: a page after the last page is not found", () => {
  const service = serviceWith(fortyFive.products);
  assert.equal(service.listProducts({ page: "3" }).status, "ok");
  for (const page of ["4", "9", "10000"]) {
    assert.deepEqual(service.listProducts({ page }), PAGE_NOT_FOUND);
  }
});

test("TC-12 REQ-05: a bad page value does not reach the repository", () => {
  const { service, calls } = spyService();
  const bad = ["0", "-1", "1.5", "abc", "10001", "1 OR 1=1", "", "1e3"];
  for (const page of [...bad, 0, -1, 1.5, ["2"], { a: "1" }, null]) {
    assert.deepEqual(service.listProducts({ page }), PAGE_NOT_FOUND);
  }
  assert.deepEqual(calls, []);
});

test("TC-13 REQ-06: page 1 of an empty catalog has a message", () => {
  assert.deepEqual(serviceWith([]).listProducts({ page: "1" }), {
    ...EMPTY_CATEGORY,
    message: "No products yet",
  });
});

test("TC-14 REQ-06: page 2 of an empty catalog is not found", () => {
  const result = serviceWith([]).listProducts({ page: "2" });
  assert.deepEqual(result, PAGE_NOT_FOUND);
});

test("TC-25 REQ-13: the filtered list has the same pages", () => {
  const service = serviceWith([
    ...numbered(25, { categories: ["Kitchen"] }),
    { name: "Rake", categories: ["Garden"] },
  ]);
  const category = "kitchen";
  const first = service.listProducts({ category });
  assert.equal(first.products.length, 20);
  assert.equal(first.products[0].name, "Item 001");
  assert.equal(first.totalPages, 2);
  const second = service.listProducts({ category, page: "2" });
  assert.equal(second.products.length, 5);
  assert.deepEqual(
    service.listProducts({ category, page: "3" }),
    PAGE_NOT_FOUND,
  );
});

test("TC-27 REQ-15: an unknown or empty category gives a message", () => {
  const service = serviceWith(kitchen.products, 20, ["Office"]);
  for (const category of ["toys", "office"]) {
    assert.deepEqual(service.listProducts({ category }), EMPTY_CATEGORY);
    assert.deepEqual(
      service.listProducts({ category, page: "2" }),
      PAGE_NOT_FOUND,
    );
  }
});

test("TC-28 REQ-15: a bad slug does not reach the repository", () => {
  const { service, calls } = spyService();
  const bad = ["Toys", "a'b", "", "a".repeat(51), "toys\n", ["toys"], null];
  for (const category of bad) {
    assert.deepEqual(service.listProducts({ category }), EMPTY_CATEGORY);
    assert.deepEqual(
      service.listProducts({ category, page: "2" }),
      PAGE_NOT_FOUND,
    );
  }
  assert.deepEqual(calls, []);
});

test("REQ-15: a slug of 50 characters reaches the repository", () => {
  const { service, calls } = spyService();
  service.listProducts({ category: "a".repeat(50) });
  assert.ok(calls.includes("countProducts"));
});
