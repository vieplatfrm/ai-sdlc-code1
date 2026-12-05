// The web pages as HTML text. All data goes through the `html` tag (TH-02).
// Only the add form of the product page needs client JavaScript (PBI #2).
const { html } = require("./html");

// main: the whole <main> element of the page.
function documentPage(title, main) {
  return String(
    html`<!doctype html>
      <html lang="en">
        <head>
          <meta charset="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <title>${title} - ShopLite</title>
          <link rel="stylesheet" href="/static/styles.css" />
        </head>
        <body>
          <header><a href="/products">ShopLite</a></header>
          ${main}
        </body>
      </html> `,
  );
}

function layout(title, content) {
  return documentPage(
    title,
    html`<main>
      <h1>${title}</h1>
      ${content}
    </main>`,
  );
}

// The image is first in the style order only. The name is first for a reader.
function listItem({ id, name, price, image }) {
  return html`<li>
    <h2><a href="/products/${id}">${name}</a></h2>
    <p>${price}</p>
    <img src="${image}" alt="${name}" width="320" height="320" />
  </li>`;
}

// The slug is encoded for the URL (TH-03). The `html` tag escapes the rest.
const listUrl = (category) =>
  `/products?category=${encodeURIComponent(category)}`;

// A page link keeps the filter (REQ-13).
function pageLink(page, category, text) {
  const url =
    category === undefined
      ? `/products?page=${page}`
      : `${listUrl(category)}&page=${page}`;
  return html`<a href="${url}">${text}</a>`;
}

// REQ-04: the page number, the total, and the previous and next controls.
function paging(page, totalPages, category) {
  return html`<nav aria-label="Pagination">
    ${page > 1 && pageLink(page - 1, category, "Previous page")}
    <span>Page ${page} of ${totalPages}</span>
    ${page < totalPages && pageLink(page + 1, category, "Next page")}
  </nav>`;
}

function categoryLink({ slug, name }, chosen) {
  const current = slug === chosen && html` aria-current="true"`;
  return html`<li><a href="${listUrl(slug)}" ${current}>${name}</a></li>`;
}

// REQ-10: choose one category. REQ-14: the clear link opens the full list.
function filterControls(categories, chosen) {
  const filtered = chosen !== undefined;
  if (!filtered && categories.length === 0) return undefined;
  return html`<nav class="categories" aria-label="Categories">
    <ul>
      ${categories.map((category) => categoryLink(category, chosen))}
    </ul>
    ${filtered && html`<a href="/products">Clear filter</a>`}
  </nav>`;
}

// The result of an "ok" list of the catalog service, with the category choices.
// category: the raw filter value. It is undefined for the full list.
function listPage({
  page,
  totalPages,
  products,
  message,
  categories = [],
  category,
}) {
  return layout(
    "Products",
    html`${filterControls(categories, category)}
      ${message && html`<p>${message}</p>`}
      <ul class="products">
        ${products.map(listItem)}
      </ul>
      ${paging(page, totalPages, category)}`,
  );
}

// public/cart-add.mjs sends the form and turns the button on. With no script,
// the browser must not send it: the cart accepts only JSON.
// ttlDays: the script reads it from its own element (the CSP allows no code).
function addForm(id, ttlDays) {
  return html`<form class="add" method="post" action="/cart/lines">
      <input type="hidden" name="productId" value="${id}" />
      <label for="quantity">Quantity</label>
      <input
        id="quantity"
        name="quantity"
        value="1"
        inputmode="numeric"
        size="3"
      />
      <button disabled>Add to cart</button>
    </form>
    <p role="status"></p>
    <noscript>
      <p>The cart needs JavaScript. Turn on JavaScript to add to your cart.</p>
    </noscript>
    <script
      type="module"
      src="/static/cart-add.mjs"
      data-ttl-days="${ttlDays}"
    ></script>`;
}

// product: of an "ok" result of the catalog service. ttlDays: CART_TTL_DAYS.
function productPage(product, ttlDays) {
  const { id, name, price, description, categories, image } = product;
  return layout(
    name,
    html`<img src="${image}" alt="${name}" width="320" height="320" />
      <p>${price}</p>
      ${description && html`<p class="description">${description}</p>`}
      ${addForm(id, ttlDays)}
      <h2>Categories</h2>
      <ul>
        ${categories.map((category) => html`<li>${category}</li>`)}
      </ul>
      <p><a href="/products">Go to the product list</a></p>`,
  );
}

function messagePage(message) {
  return layout(
    message,
    html`<p><a href="/products">Go to the product list</a></p>`,
  );
}

module.exports = { documentPage, listPage, productPage, messagePage };
