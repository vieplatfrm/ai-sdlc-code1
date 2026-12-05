// The `html` escape tag, the list view and the product view.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { html } = require("../../src/catalog/html");
const { listPage, productPage } = require("../../src/catalog/views");

const MUG = {
  id: 1,
  name: "Blue mug",
  price: "9.50 EUR",
  image: "/static/blue-mug.png",
};

const list = (page, totalPages) =>
  listPage({ page, totalPages, products: [MUG] });

test("TC-16 REQ-07: the html tag escapes each value (TH-02)", () => {
  const out = String(html`<p title="${`"'`}">${"<b>&</b>"}</p>`);
  assert.equal(out, '<p title="&quot;&#39;">&lt;b&gt;&amp;&lt;/b&gt;</p>');
});

test("REQ-02: the html tag keeps nested html and joins lists", () => {
  const items = ["<a>", "b"].map((text) => html`<li>${text}</li>`);
  const out = String(
    html`<ul>
        ${items}
      </ul>
      ${undefined}${false}${0}`,
  );
  // Prettier formats the templates, so remove the space around the tags.
  const tight = out.replace(/\s*(<[^>]+>)\s*/g, "$1");
  assert.equal(tight, "<ul><li>&lt;a&gt;</li><li>b</li></ul>0");
});

test("TC-05 REQ-02: a list item has name, price and image with alt", () => {
  const out = list(1, 1);
  assert.match(out, /<h2><a href="\/products\/1">Blue mug<\/a><\/h2>/);
  assert.match(out, /9\.50 EUR/);
  assert.match(out, /<img src="\/static\/blue-mug\.png" alt="Blue mug"/);
});

test("TC-10 REQ-04: previous and next links on pages 1, 2 and 3 of 3", () => {
  for (const page of [1, 2, 3]) {
    const out = list(page, 3);
    assert.ok(out.includes(`Page ${page} of 3`));
    assert.equal(out.includes("Previous page</a>"), page > 1);
    assert.equal(out.includes("Next page</a>"), page < 3);
  }
  assert.match(list(2, 3), /href="\/products\?page=1"/);
  assert.match(list(2, 3), /href="\/products\?page=3"/);
});

const DETAILS = {
  ...MUG,
  description: "A mug for tea.",
  categories: ["Gifts", "Kitchen"],
};

test("REQ-07: the product view shows all fields and categories", () => {
  const out = productPage(DETAILS);
  assert.match(out, /<h1>Blue mug<\/h1>/);
  assert.match(out, /9\.50 EUR/);
  assert.match(out, /A mug for tea\./);
  assert.match(out, /<li>Gifts<\/li>\s*<li>Kitchen<\/li>/);
  assert.match(out, /<img\s+src="\/static\/blue-mug\.png"\s+alt="Blue mug"/);
});

test("TC-16 REQ-07: the product view escapes the data (TH-02)", () => {
  const hostile = `<script>"&'`;
  const out = productPage({
    ...DETAILS,
    name: hostile,
    description: hostile,
    categories: [hostile],
  });
  assert.ok(out.includes("&lt;script&gt;&quot;&amp;&#39;"));
  // The only script element is the add script of the page.
  assert.equal(out.match(/<script/g).length, 1);
});

test("REQ-07: the product view has no empty description", () => {
  assert.doesNotMatch(
    productPage({ ...DETAILS, description: "" }),
    /class="description"/,
  );
});

const CATEGORIES = [
  { slug: "gifts", name: "Gifts" },
  { slug: "kitchen", name: "Kitchen" },
];

const filtered = (overrides) =>
  listPage({
    page: 1,
    totalPages: 1,
    products: [MUG],
    categories: CATEGORIES,
    category: "kitchen",
    ...overrides,
  });

test("REQ-10: each category is a link, and no category is chosen", () => {
  const out = filtered({ category: undefined });
  assert.match(out, /<nav class="categories" aria-label="Categories">/);
  assert.match(out, /<a href="\/products\?category=gifts" ?>Gifts<\/a>/);
  assert.match(out, /<a href="\/products\?category=kitchen" ?>Kitchen<\/a>/);
  assert.doesNotMatch(out, /aria-current|Clear filter/);
});

test("REQ-10: no categories and no filter give no category controls", () => {
  assert.doesNotMatch(list(1, 1), /aria-label="Categories"|Clear filter/);
});

test("TC-23 REQ-11: filter links encode the slug (TH-03)", () => {
  const slug = `a b&c="d"/#`;
  const out = filtered({
    totalPages: 2,
    categories: [{ slug, name: "Odd" }],
    category: slug,
  });
  const encoded = "a%20b%26c%3D%22d%22%2F%23";
  assert.ok(out.includes(`href="/products?category=${encoded}"`));
  assert.ok(out.includes(`href="/products?category=${encoded}&amp;page=2"`));
  assert.ok(!out.includes(slug));
});

test("REQ-13: both paging links keep the filter", () => {
  const out = filtered({ page: 2, totalPages: 3 });
  assert.match(out, /href="\/products\?category=kitchen&amp;page=1"/);
  assert.match(out, /href="\/products\?category=kitchen&amp;page=3"/);
});

test("TC-26 REQ-14: the clear filter link has no query", () => {
  assert.match(filtered(), /<a href="\/products">Clear filter<\/a>/);
});

test("REQ-14: an empty filtered list can clear the filter", () => {
  const out = filtered({
    products: [],
    categories: [],
    category: "toys",
    message: "No products in this category",
  });
  assert.match(out, /No products in this category/);
  assert.match(out, /<a href="\/products">Clear filter<\/a>/);
});
