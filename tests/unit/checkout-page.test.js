// The checkout page script: the token (REQ-13).
const test = require("node:test");
const assert = require("node:assert/strict");
const { webcrypto } = require("node:crypto");

test("REQ-13: a token has 22 base64url characters", async () => {
  const { newToken } = await import("../../src/public/checkout-page.mjs");
  const token = newToken(webcrypto);
  assert.match(token, /^[A-Za-z0-9_-]{22}$/);
});

test("REQ-13: two tokens differ", async () => {
  const { newToken } = await import("../../src/public/checkout-page.mjs");
  assert.notEqual(newToken(webcrypto), newToken(webcrypto));
});

test("REQ-14: the page gives the script the cart age limit", () => {
  const { checkoutPage } = require("../../src/checkout/views");
  assert.match(checkoutPage(30), /data-ttl-days="30"/);
});

test("REQ-14: the cart page links to the checkout when it has lines", () => {
  const { cartMain } = require("../../src/cart/views");
  const line = {
    productId: 1,
    name: "Mug",
    unitPrice: "9.50 EUR",
    quantity: 1,
    lineTotal: "9.50 EUR",
  };
  assert.match(
    cartMain({ lines: [line], total: "9.50 EUR" }),
    /href="\/checkout"/,
  );
  assert.doesNotMatch(cartMain({ lines: [], total: "0.00 EUR" }), /\/checkout/);
});

// A small fake window. The server answers with data-total-minor in #review.
function fakeWindow({ reviewTotal, refusalTotal, status = 200 }) {
  const requests = [];
  const node = (attrs = {}) => ({
    getAttribute: (name) => attrs[name] ?? null,
    hasAttribute: (name) => name in attrs,
    querySelector: () => null,
    setAttribute() {},
    focus() {},
  });
  const input = { value: "x", setAttribute() {}, removeAttribute() {} };
  const button = { disabled: false };
  const listeners = {};
  const form = {
    hidden: true,
    addEventListener: (type, fn) => (listeners[type] = fn),
    querySelector: (selector) => (selector.includes("submit") ? button : input),
    querySelectorAll: () => [],
  };
  const holder = { replaceWith() {} };
  const window = {
    console: { error() {} },
    crypto: { getRandomValues: (bytes) => bytes },
    localStorage: {
      getItem: () => JSON.stringify({ v: 1, changed: 1e10, lines: [[1, 2]] }),
      removeItem() {},
    },
    DOMParser: class {
      parseFromString(text) {
        const total = text === "review" ? reviewTotal : refusalTotal;
        const found = node({ "data-can-place": "", "data-total-minor": total });
        return {
          querySelector: (selector) =>
            selector === "#confirmation" ? null : found,
        };
      }
    },
    async fetch(path, { body }) {
      requests.push({ path, body: JSON.parse(body) });
      const view = path === "/checkout/view";
      return {
        status: view ? 200 : status,
        text: async () => (view ? "review" : "refusal"),
      };
    },
  };
  window.document = {
    querySelector: (selector) => {
      if (selector === "#delivery") return form;
      if (selector === "noscript") return null;
      return holder;
    },
    adoptNode: (found) => found,
    createElement: () => node(),
  };
  return {
    window,
    requests,
    submit: () => listeners.submit({ preventDefault() {} }),
  };
}

test("REQ-12: the page script sends seenTotal, the total of the review", async () => {
  const { startCheckoutPage } =
    await import("../../src/public/checkout-page.mjs");
  const fake = fakeWindow({ reviewTotal: "950" });
  const page = startCheckoutPage(fake.window, { ttlDays: 30 });
  await page.idle();
  fake.submit();
  await page.idle();
  const order = fake.requests.find((r) => r.path === "/checkout/orders");
  assert.equal(order.body.seenTotal, 950);
});

test("REQ-12: after a price rejection the next place sends the new total", async () => {
  const { startCheckoutPage } =
    await import("../../src/public/checkout-page.mjs");
  const fake = fakeWindow({
    reviewTotal: "950",
    refusalTotal: "1000",
    status: 409,
  });
  const page = startCheckoutPage(fake.window, { ttlDays: 30 });
  await page.idle();
  fake.submit();
  await page.idle();
  await new Promise((resolve) => setImmediate(resolve));
  fake.submit();
  await page.idle();
  const orders = fake.requests.filter((r) => r.path === "/checkout/orders");
  assert.deepEqual(
    orders.map((r) => r.body.seenTotal),
    [950, 1000],
  );
});

test("REQ-12: the review and the refusal carry the total in minor units", () => {
  const {
    reviewFragment,
    refusalFragment,
  } = require("../../src/checkout/views");
  const ok = reviewFragment({
    lines: [],
    total: "9.50 EUR",
    totalMinor: 950,
    message: "m",
    canPlace: true,
  });
  assert.match(ok, /data-total-minor="950"/);
  const no = refusalFragment({
    message: "m",
    total: "10.00 EUR",
    totalMinor: 1000,
  });
  assert.match(no, /data-total-minor="1000"/);
});
