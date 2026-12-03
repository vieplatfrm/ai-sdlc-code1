const test = require("node:test");
const assert = require("node:assert/strict");
const { serviceWith, spyService } = require("./catalog-service");
const kitchen = require("../fixtures/catalog-kitchen.json");

const PLACEHOLDER = "/static/placeholder.svg";
const NOT_FOUND = { status: "not_found", message: "Product not found" };
const mug = { ...kitchen.products[0], description: "A blue mug." };

function onlyProduct(product) {
  const service = serviceWith([product]);
  const [item] = service.listProducts().products;
  return { item, details: service.getProduct(String(item.id)).product };
}

test("TC-04 REQ-02 REQ-16: a list item has the shown fields only", () => {
  const { item } = onlyProduct(mug);
  assert.deepEqual(item, {
    id: item.id,
    name: "Blue mug",
    price: "9.50 EUR",
    image: "/static/blue-mug.png",
  });
});

test("TC-15 REQ-07 REQ-16: details have the shown fields only", () => {
  const service = serviceWith([mug]);
  assert.deepEqual(service.getProduct("1"), {
    status: "ok",
    product: {
      id: 1,
      name: "Blue mug",
      price: "9.50 EUR",
      description: "A blue mug.",
      categories: ["Gifts", "Kitchen"],
      image: "/static/blue-mug.png",
    },
  });
});

test("TC-17 REQ-08: a product with no image gets the placeholder", () => {
  const { item, details } = onlyProduct({ name: "Plain cup" });
  assert.equal(item.image, PLACEHOLDER);
  assert.equal(details.image, PLACEHOLDER);
});

test("TC-18 REQ-08: an unsafe image path gets the placeholder", () => {
  const unsafe = [
    "http://evil.test/x.png",
    "//evil.test/x.png",
    "../x.png",
    "javascript:x",
    "/static/../x.png",
    "/static/%2e%2e/x.png",
    "/static/..\\x.png",
    "/static/",
    "/other/x.png",
  ];
  for (const imagePath of unsafe) {
    const { item, details } = onlyProduct({ name: "Cup", imagePath });
    assert.equal(item.image, PLACEHOLDER, imagePath);
    assert.equal(details.image, PLACEHOLDER, imagePath);
  }
});

test("REQ-08: an image path in a folder under /static/ stays", () => {
  const imagePath = "/static/img/cup_2.v1.png";
  const { item } = onlyProduct({ name: "Cup", imagePath });
  assert.equal(item.image, imagePath);
});

test("TC-19 REQ-09: an unknown ID is not found", () => {
  assert.deepEqual(serviceWith([mug]).getProduct("999"), NOT_FOUND);
});

test("TC-20 REQ-09: a bad ID does not reach the repository", () => {
  const { service, calls } = spyService();
  const bad = ["abc", "0", "-1", "1.5", "1;DROP TABLE x", "", "1e3"];
  for (const id of [...bad, "9".repeat(20), undefined, ["1"]]) {
    assert.deepEqual(service.getProduct(id), NOT_FOUND);
  }
  assert.deepEqual(calls, []);
});

test("REQ-10: categories have a slug and a name", () => {
  const service = serviceWith(kitchen.products, 20, ["Office"]);
  assert.deepEqual(service.listCategories(), [
    { slug: "garden", name: "Garden" },
    { slug: "gifts", name: "Gifts" },
    { slug: "kitchen", name: "Kitchen" },
  ]);
});

test("TC-35 REQ-10: no products gives no categories", () => {
  const service = serviceWith([], 20, ["Office"]);
  assert.deepEqual(service.listCategories(), []);
});
