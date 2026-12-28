// The order HTML (PBI #57, T-04, REQ-02, REQ-03, REQ-04, REQ-06, REQ-08, REQ-10).
// All values go through the `html` tag (TH-02). Money comes from integers.
// The page reads only the order fields below, so it never shows delivery data.
const { html } = require("../catalog/html");
const { documentPage } = require("../catalog/views");
const { formatMinor } = require("./money");
const { PAYMENT_STATES } = require("./service");

const NOT_FOUND = "Order not found";
const UNAVAILABLE = "Order not shown. Try again";

function lineRow({ name, unitMinor, quantity, lineMinor }, currency) {
  return html`<tr>
    <th scope="row">${name}</th>
    <td>${formatMinor(unitMinor, currency)}</td>
    <td>${quantity}</td>
    <td>${formatMinor(lineMinor, currency)}</td>
  </tr>`;
}

// order: the order of the service viewOrder. An unknown state throws.
function orderPage({ reference, totalMinor, currency, paymentState, lines }) {
  if (!PAYMENT_STATES.includes(paymentState)) {
    throw new Error("Unknown payment state");
  }
  return documentPage(
    "Order",
    html`<main class="order">
      <h1>Order</h1>
      <p>Reference: <strong>${reference}</strong></p>
      <table class="cart order-lines">
        <thead>
          <tr>
            <th scope="col">Product</th>
            <th scope="col">Price</th>
            <th scope="col">Quantity</th>
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          ${lines.map((line) => lineRow(line, currency))}
        </tbody>
      </table>
      <p>Total: ${formatMinor(totalMinor, currency)}</p>
      <p>Payment state: <strong>${paymentState}</strong></p>
      <p><a href="/products">Go to the product list</a></p>
    </main>`,
  );
}

// One fixed page. It takes no input, so the body is the same for each case.
function notFoundPage() {
  return documentPage(
    NOT_FOUND,
    html`<main class="order">
      <h1>${NOT_FOUND}</h1>
      <p>Check the reference and open the order again.</p>
      <p><a href="/products">Go to the product list</a></p>
    </main>`,
  );
}

function errorPage() {
  return documentPage(
    UNAVAILABLE,
    html`<main class="order">
      <h1>${UNAVAILABLE}</h1>
      <p>Open the order again in a short time.</p>
    </main>`,
  );
}

module.exports = { orderPage, notFoundPage, errorPage };
