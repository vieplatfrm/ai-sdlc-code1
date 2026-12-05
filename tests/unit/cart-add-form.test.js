// The "Add to cart" form of the product page and its headers.
const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const { createApp } = require("../../src/app");
const { loadConfig } = require("../../src/config");
const { createCatalogRepository } = require("../../src/catalog/repository");
const { productPage } = require("../../src/catalog/views");
const { catalogDb } = require("./catalog-db");

const MUG = {
  id: 7,
  name: "Mug",
  price: "9.50 EUR",
  image: "/static/placeholder.svg",
  description: "",
  categories: [],
};

test("TC-43 REQ-08: the add form has a labelled quantity input", () => {
  const out = productPage(MUG, 30);
  assert.match(out, /<form[^>]*method="post"[^>]*action="\/cart\/lines"/);
  assert.match(out, /type="hidden" name="productId" value="7"/);
  assert.match(out, /<label for="quantity">Quantity<\/label>/);
  assert.match(out, /<input\s+id="quantity"\s+name="quantity"\s+value="1"/);
  assert.match(out, /<p role="status"><\/p>/);
  assert.match(out, /<noscript>[\s\S]*JavaScript[\s\S]*<\/noscript>/);
});

// A submit with no script would send a form body, which the cart rejects.
test("REQ-01: the button is off until the script starts", () => {
  assert.match(productPage(MUG, 30), /<button disabled>Add to cart<\/button>/);
});

test("TC-40 REQ-01: the add form page escapes the name (TH-04)", () => {
  const out = productPage({ ...MUG, name: `<script>"'` }, 30);
  assert.ok(out.includes("&lt;script&gt;&quot;&#39;"));
  assert.equal(out.match(/<script/g).length, 1);
});

test("TC-59 REQ-21: the product page has one own script and the CSP", async () => {
  const app = createApp({
    config: loadConfig({ CART_TTL_DAYS: "7" }),
    repository: createCatalogRepository(catalogDb([{ name: "Mug" }])),
  });
  const response = await request(app).get("/products/1");
  assert.equal(
    response.headers["content-security-policy"],
    "script-src 'self'",
  );
  const scripts = response.text.match(/<script[\s\S]*?<\/script>/g);
  assert.equal(scripts.length, 1);
  assert.match(scripts[0], /type="module"/);
  assert.match(scripts[0], /src="\/static\/cart-add\.mjs"/);
  assert.match(scripts[0], /data-ttl-days="7"/);
  assert.match(scripts[0], /><\/script>$/); // no inline code (TH-03)
});
