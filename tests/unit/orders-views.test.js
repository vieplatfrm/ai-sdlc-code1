// The order HTML (PBI #57, T-04): REQ-02, REQ-03, REQ-04, REQ-06, REQ-08, REQ-10, TH-02.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  orderPage,
  notFoundPage,
  errorPage,
} = require("../../src/orders/views");

const REF = "AAAAAAAAAAAAAAAAAAAAAA";
const order = (overrides = {}) => ({
  reference: REF,
  totalMinor: 1900,
  currency: "EUR",
  paymentState: "unpaid",
  lines: [
    { name: "Mug", unitMinor: 950, quantity: 2, lineMinor: 1900 },
    { name: "Plate", unitMinor: 400, quantity: 1, lineMinor: 400 },
  ],
  ...overrides,
});

test("TC-05 the page shows the reference", () => {
  assert.ok(orderPage(order()).includes(REF));
});

test("TC-04 a line shows name, unit price, quantity and line total", () => {
  const text = orderPage(order());
  for (const part of ["Mug", "9.50 EUR", ">2<", "19.00 EUR"]) {
    assert.ok(text.includes(part), part);
  }
});

test("TC-06 lines are in the given order, each with its own total", () => {
  const text = orderPage(order());
  assert.ok(text.indexOf("Mug") < text.indexOf("Plate"));
  assert.ok(text.includes("4.00 EUR"));
});

test("TC-12 the total comes from totalMinor", () => {
  const text = orderPage(order({ totalMinor: 1900 }));
  assert.match(text, /Total:[^<]*19\.00 EUR/);
});

for (const state of ["unpaid", "paid", "failed"]) {
  test(`TC-13..15 the page shows the state ${state}`, () => {
    assert.match(orderPage(order({ paymentState: state })), new RegExp(state));
  });
}

test("TC-16 an unknown state is never shown", () => {
  assert.throws(() => orderPage(order({ paymentState: "refunded" })));
});

test("TC-42 product names are escaped", () => {
  for (const name of ["<script>alert(1)</script>", '"><img src=x onerror=1>']) {
    const text = orderPage(
      order({ lines: [{ name, unitMinor: 1, quantity: 1, lineMinor: 1 }] }),
    );
    assert.ok(!text.includes("<script>alert"));
    assert.ok(!text.includes("<img"));
    assert.ok(!/<script/.test(text));
    assert.ok(text.includes("&lt;"));
  }
});

test("TC-31 the page shows no delivery detail", () => {
  const text = orderPage(order({ street: "1 Test Road", city: "Town" }));
  assert.ok(!text.includes("1 Test Road"));
  assert.ok(!text.includes("Town"));
});

test("TC-28 the not-found page has one hint and no reference", () => {
  const text = notFoundPage();
  assert.ok(text.includes("Order not found"));
  assert.match(text, /check the reference/i);
  assert.ok(!text.includes(REF));
});

test("TC-30 the not-found page is the same each time", () => {
  assert.equal(notFoundPage(), notFoundPage());
});

test("the error page shows a retry message and no order data", () => {
  const text = errorPage();
  assert.ok(text.includes("Order not shown. Try again"));
  assert.ok(!/Total/.test(text));
});

test("TC-35 TC-36 the CSS lets long names wrap at 360 px", () => {
  const css = fs.readFileSync(
    path.join(__dirname, "../../src/public/styles.css"),
    "utf8",
  );
  assert.match(css, /\.order\b[^{]*\{[^}]*table-layout:\s*fixed/);
  assert.match(css, /overflow-wrap:\s*anywhere/);
  assert.match(orderPage(order()), /name="viewport"/);
});
