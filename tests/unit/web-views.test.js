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
  assert.doesNotMatch(out, /<script/);
});

test("REQ-07: the product view has no empty description", () => {
  assert.doesNotMatch(
    productPage({ ...DETAILS, description: "" }),
    /class="description"/,
  );
});
