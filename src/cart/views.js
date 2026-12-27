// The cart HTML. All values go through the `html` tag (TH-04).
// public/cart-page.mjs puts <main> in the page and sends the forms (ADR-03).
const { html } = require("../catalog/html");
const { documentPage } = require("../catalog/views");

const TITLE = "Shopping cart";

// A removal and a quantity change. A source failure gives no name or price.
function lineRow({ id, name, unitPrice, quantity, lineTotal, ...state }) {
  const label = name ?? `Product ${id}`;
  const path = `/cart/lines/${id}`;
  return html`<tr ${state.flagged && html`class="flagged"`}>
    <th scope="row">
      ${label} ${state.message && html`<p>${state.message}</p>`}
    </th>
    <td>${unitPrice}</td>
    <td>
      <form method="post" action="${path}">
        <label for="quantity-${id}" class="hidden">Quantity of ${label}</label>
        <input
          id="quantity-${id}"
          name="quantity"
          value="${quantity}"
          inputmode="numeric"
          size="3"
        />
        <button>Update<span class="hidden"> ${label}</span></button>
      </form>
      <form method="post" action="${path}/delete">
        <button>Remove<span class="hidden"> ${label}</span></button>
      </form>
    </td>
    <td>${lineTotal}</td>
  </tr>`;
}

function lineTable(lines) {
  return html`<table class="cart">
    <thead>
      <tr>
        <th scope="col">Product</th>
        <th scope="col">Price</th>
        <th scope="col">Quantity</th>
        <th scope="col">Total</th>
      </tr>
    </thead>
    <tbody>
      ${lines.map(lineRow)}
    </tbody>
  </table>`;
}

// data-cart: the cart to store. data-clear: clear the store (TH-01, REQ-05).
// With neither, the browser keeps its store.
function main({ cart, clear }, messages, content) {
  const stored = cart && html`data-cart="${JSON.stringify(cart)}"`;
  return html`<main ${stored} ${clear && html`data-clear`}>
    <h1>${TITLE}</h1>
    <p role="status">${messages.filter(Boolean).join(". ")}</p>
    ${content}
    <p><a href="/products">Go to the product list</a></p>
  </main>`;
}

// result: a result of the cart service.
function cartMain(result) {
  const { lines, total, message, emptyMessage } = result;
  return String(
    main(
      result,
      [message, emptyMessage],
      html`${lines.length > 0 && lineTable(lines)}
      ${total !== undefined && html`<p>Total: ${total}</p>`}
      ${lines.length > 0 && html`<p><a href="/checkout">Go to checkout</a></p>`}`,
    ),
  );
}

// The server does not know the cart, so the page has no lines (ADR-01).
// ttlDays: the script reads it from its own element (the CSP allows no code).
function cartPage(ttlDays) {
  const noScript = html`<noscript>
    <p>The cart needs JavaScript. Turn on JavaScript to see your cart.</p>
  </noscript>`;
  const script = html`<script
    type="module"
    src="/static/cart-page.mjs"
    data-ttl-days="${ttlDays}"
  ></script>`;
  return documentPage(TITLE, html`${main({}, [], noScript)} ${script}`);
}

module.exports = { cartMain, cartPage };
