// The web pages as HTML text. All data goes through the `html` tag (TH-02).
// The pages need no client JavaScript (ADR-03).
const { html } = require("./html");

function layout(title, content) {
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
          <main>
            <h1>${title}</h1>
            ${content}
          </main>
        </body>
      </html> `,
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

function pageLink(page, text) {
  return html`<a href="/products?page=${page}">${text}</a>`;
}

// REQ-04: the page number, the total, and the previous and next controls.
function paging(page, totalPages) {
  return html`<nav aria-label="Pagination">
    ${page > 1 && pageLink(page - 1, "Previous page")}
    <span>Page ${page} of ${totalPages}</span>
    ${page < totalPages && pageLink(page + 1, "Next page")}
  </nav>`;
}

// The arguments are an "ok" result of the catalog service.
function listPage({ page, totalPages, products, message }) {
  return layout(
    "Products",
    html`${message && html`<p>${message}</p>`}
      <ul class="products">
        ${products.map(listItem)}
      </ul>
      ${paging(page, totalPages)}`,
  );
}

// The argument is the product of an "ok" result of the catalog service.
function productPage({ name, price, description, categories, image }) {
  return layout(
    name,
    html`<img src="${image}" alt="${name}" width="320" height="320" />
      <p>${price}</p>
      ${description && html`<p class="description">${description}</p>`}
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

module.exports = { listPage, productPage, messagePage };
