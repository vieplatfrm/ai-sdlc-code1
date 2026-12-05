// The cart HTML of a service result.
const test = require("node:test");
const assert = require("node:assert/strict");
const { cartPage, cartMain } = require("../../src/cart/views");
const { stored, setup, MUG } = require("./cart-stub");

const view = async (cart, options) =>
  cartMain(await setup(options).service.view({ cart }));

const dataCart = (markup) => {
  const found = markup.match(/data-cart="([^"]*)"/);
  return found && JSON.parse(found[1].replaceAll("&quot;", '"'));
};

test("TC-04 REQ-03: a line shows name, unit price, quantity and total", async () => {
  const markup = await view(stored([1, 3]));
  for (const text of ["Mug", "9.50 EUR", 'value="3"', "28.50 EUR"]) {
    assert.ok(markup.includes(text), text);
  }
  assert.match(markup, /Total: 28\.50 EUR/);
});

test("TC-34 REQ-03: main has data-cart and a status element", async () => {
  const cart = stored([1, 3]);
  const markup = await view(cart);
  assert.match(markup, /^<main\s/);
  assert.deepEqual(dataCart(markup), cart);
  assert.match(markup, /<p role="status">\s*<\/p>/);
  assert.doesNotMatch(markup, /data-clear/);
});

test("TC-14 REQ-10: an empty cart shows the message and 0.00", async () => {
  const markup = await view(stored());
  assert.match(markup, /<p role="status">\s*Your cart is empty\s*<\/p>/);
  assert.match(markup, /Total: 0\.00 EUR/);
  assert.doesNotMatch(markup, /<table/);
});

test("TC-26 REQ-16 REQ-17: a flagged line keeps its quantity", async () => {
  const cart = stored([1, 4]);
  const markup = await view(cart, { products: [{ ...MUG, stock: 0 }] });
  assert.match(markup, /<tr class="flagged">/);
  assert.ok(markup.includes("Only 0 available"));
  assert.ok(markup.includes('value="4"'));
  assert.deepEqual(dataCart(markup), cart);
});

test("TC-27 REQ-18: a missing product shows the line message", async () => {
  const markup = await view(stored([9, 2]));
  assert.ok(markup.includes("Product 9"));
  assert.ok(markup.includes("Product not available"));
  assert.ok(markup.includes('action="/cart/lines/9/delete"'));
});

test("TC-31 REQ-20: a source failure shows no prices and no totals", async () => {
  const { service, state } = setup();
  state.down = true;
  const markup = cartMain(await service.view({ cart: stored([1, 2]) }));
  assert.ok(markup.includes("Prices and stock are not available"));
  assert.doesNotMatch(markup, /EUR|Total:|data-cart|SQL/);
  assert.ok(markup.includes('value="2"'));
});

test("TC-38 REQ-03: a bad cart tells the browser to clear its store", async () => {
  const markup = await view({ v: 9 });
  assert.match(markup, /<main[^>]*\sdata-clear/);
  assert.doesNotMatch(markup, /data-cart/);
});

test("TC-40 REQ-03: a product name is escaped (TH-04)", async () => {
  const name = `<script>alert("x")</script> & 'y'`;
  const markup = await view(stored([1, 1]), {
    products: [{ ...MUG, name }],
  });
  assert.doesNotMatch(markup, /<script|'y'|alert\("/);
  assert.ok(markup.includes("&lt;script&gt;"));
});

test("TC-43 REQ-08: each quantity input has a label", async () => {
  const markup = await view(stored([1, 1], [2, 1]));
  for (const id of [1, 2]) {
    assert.ok(markup.includes(`<label for="quantity-${id}"`));
    assert.ok(markup.includes(`id="quantity-${id}"`));
  }
});

test("TC-43 REQ-08: the page has a noscript message", () => {
  const markup = cartPage(30);
  assert.match(markup, /<noscript>[\s\S]*JavaScript[\s\S]*<\/noscript>/);
  assert.match(markup, /<p role="status">/);
  assert.match(markup, /name="viewport"/);
});

test("TC-59 REQ-05: the page has one own script with the cart age", () => {
  const scripts = cartPage(7).match(/<script[\s\S]*?<\/script>/g);
  assert.equal(scripts.length, 1);
  assert.match(scripts[0], /type="module"/);
  assert.match(scripts[0], /src="\/static\/cart-page\.mjs"/);
  assert.match(scripts[0], /data-ttl-days="7"/);
  assert.match(scripts[0], /><\/script>$/); // no inline code (TH-03)
});
