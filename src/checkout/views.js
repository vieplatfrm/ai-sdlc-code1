// The checkout HTML (PBI #55, T-06). All values go through the `html` tag (TH-02).
// public/checkout-page.mjs (T-08) puts the review in the page and sends the form.
const { html } = require("../catalog/html");
const { documentPage } = require("../catalog/views");
const { FIELDS, MAX_LENGTH } = require("./input");

const TITLE = "Checkout";
const NOTICE =
  "Enter made-up data only. ShopLite deletes orders after 30 days.";

const LABELS = {
  fullName: "Full name",
  street: "Street",
  city: "City",
  postalCode: "Postal code",
  country: "Country",
};

const AUTOCOMPLETE = {
  fullName: "name",
  street: "street-address",
  city: "address-level2",
  postalCode: "postal-code",
  country: "country-name",
};

function lineRow({ productId, name, unitPrice, quantity, lineTotal, message }) {
  const label = name ?? `Product ${productId}`;
  return html`<tr ${message && html`class="flagged"`}>
    <th scope="row">${label} ${message && html`<p>${message}</p>`}</th>
    <td>${unitPrice}</td>
    <td>${quantity}</td>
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

// The review of a view result. data-can-place tells the page script to show
// the form (REQ-02: an empty cart offers no place action). data-total-minor
// is the total that the page script sends back as seenTotal (REQ-12).
// result: the result of the checkout service view.
function reviewFragment({ lines, total, totalMinor, message, canPlace }) {
  return String(
    html`<div
      id="review"
      ${canPlace && html`data-can-place`}
      ${totalMinor !== undefined && html`data-total-minor="${totalMinor}"`}
    >
      <p role="status">${message}</p>
      ${lines && lines.length > 0 && lineTable(lines)}
      ${total !== undefined && lines && html`<p>Total: ${total}</p>`}
    </div>`,
  );
}

function field(name) {
  return html`<p>
    <label for="${name}">${LABELS[name]}</label>
    <input
      id="${name}"
      name="${name}"
      type="text"
      required
      maxlength="${MAX_LENGTH}"
      autocomplete="${AUTOCOMPLETE[name]}"
    />
  </p>`;
}

// The shell has no cart: the cart is in the browser (plan, Design).
// The form is hidden until the script finds a cart that it can place.
// ttlDays: the script reads it from its own element (the CSP allows no code).
function checkoutPage(ttlDays) {
  const noScript = html`<noscript>
    <p>Checkout needs JavaScript. Turn on JavaScript to place an order.</p>
  </noscript>`;
  const script = html`<script
    type="module"
    src="/static/checkout-page.mjs"
    data-ttl-days="${ttlDays}"
  ></script>`;
  return documentPage(
    TITLE,
    html`<main class="checkout">
        <h1>${TITLE}</h1>
        <div id="review"><p role="status"></p></div>
        ${noScript}
        <p class="notice">${NOTICE}</p>
        <form id="delivery" method="post" action="/checkout/orders" hidden>
          <h2>Delivery details</h2>
          ${FIELDS.map(field)}
          <button type="submit">Place order</button>
        </form>
        <p><a href="/cart">Back to the cart</a></p>
      </main>
      ${script}`,
  );
}

// The answer of a placement that did not make an order (409 and 503).
// result: the result of the checkout service place.
function refusalFragment({ message, lines, total, totalMinor }) {
  const items = (lines ?? []).map(
    ({ productId, message: text }) =>
      html`<li data-product-id="${productId}">${text}</li>`,
  );
  return String(
    html`<div
      id="review"
      ${totalMinor !== undefined && html`data-total-minor="${totalMinor}"`}
    >
      <p role="alert">${message}</p>
      ${
        items.length > 0 &&
        html`<ul>
          ${items}
        </ul>`
      }
      ${total !== undefined && html`<p>Total: ${total}</p>`}
    </div>`,
  );
}

// The confirmation after an order. The page script clears the cart (REQ-14).
function confirmationFragment({ reference, total }) {
  return String(
    html`<section id="confirmation" data-reference="${reference}">
      <h2>Order placed</h2>
      <p>Your order reference is <strong>${reference}</strong>.</p>
      <p>Total: ${total}</p>
      <p><a href="/orders/${reference}">View your order</a></p>
    </section>`,
  );
}

module.exports = {
  checkoutPage,
  confirmationFragment,
  refusalFragment,
  reviewFragment,
  NOTICE,
};
