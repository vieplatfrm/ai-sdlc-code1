// The add script of the product page. The window and the server are fakes.
const test = require("node:test");
const assert = require("node:assert/strict");

const KEY = "shoplite.cart";
const NOT_CHANGED = "Cart not changed. Try again";
const nowS = () => Math.floor(Date.now() / 1000);
const cart = (...lines) => ({ v: 1, changed: nowS(), lines });
const FIELDS = { productId: "1", quantity: "2" };

// A fake <main> of a server answer. `data` stands for its attributes.
function answerMain(data) {
  if (data.plain) return { querySelector: () => null };
  return {
    getAttribute: () => (data.cart ? JSON.stringify(data.cart) : null),
    hasAttribute: () => Boolean(data.clear),
    querySelector: () => ({ textContent: ` ${data.message ?? ""} ` }),
  };
}

// answers: one for each request. An Error is a network failure.
async function setup({ stored, answers = [], storage } = {}) {
  const items = new Map(stored ? [[KEY, JSON.stringify(stored)]] : []);
  const requests = [];
  const opened = [];
  const listeners = {};
  const status = {
    textContent: "",
    attributes: {},
    focused: 0,
    setAttribute: (name, value) => (status.attributes[name] = value),
    focus: () => (status.focused += 1),
  };
  const button = { disabled: true };
  const form = {
    fields: FIELDS,
    getAttribute: () => "/cart/lines",
    querySelector: () => button,
    addEventListener: (type, listener) => (listeners[type] = listener),
  };
  const window = {
    console: { error() {} },
    document: {
      querySelector: (selector) => (selector === "form.add" ? form : status),
    },
    addEventListener: (type, listener) => (listeners[type] = listener),
    location: { assign: (path) => opened.push(path) },
    localStorage: storage ?? {
      getItem: (key) => items.get(key) ?? null,
      setItem: (key, value) => items.set(key, value),
      removeItem: (key) => items.delete(key),
    },
    FormData: class {
      constructor(source) {
        return Object.entries(source.fields);
      }
    },
    DOMParser: class {
      parseFromString(data) {
        return { querySelector: () => answerMain(data) };
      }
    },
    async fetch(path, { method, headers, body }) {
      requests.push({ path, method, headers, body: JSON.parse(body) });
      const answer = answers.shift() ?? {};
      if (answer instanceof Error) throw answer;
      return { text: async () => answer };
    },
  };
  const { startAddForm } = await import("../../src/public/cart-add.mjs");
  const app = startAddForm(window, { ttlDays: 30 });
  const event = { preventDefault: () => (event.prevented = true) };
  const send = () => listeners.submit(event);
  const submit = async () => {
    send();
    await app.idle();
  };
  const store = () => items.has(KEY) && JSON.parse(items.get(KEY));
  const restore = () => listeners.pageshow({ persisted: true });
  return {
    ...{ items, requests, opened, status, button, event },
    ...{ send, submit, store, restore, idle: app.idle },
  };
}

test("REQ-01: the script turns the button on and sends nothing", async () => {
  const { button, requests } = await setup();
  assert.equal(button.disabled, false);
  assert.equal(requests.length, 0);
});

test("REQ-21: an add sends the latest cart, saves it and opens /cart", async () => {
  const next = cart([1, 2], [2, 1]);
  const page = await setup({ answers: [{ cart: next }] });
  // Another tab writes the store after this page opened.
  const latest = cart([2, 1]);
  page.items.set(KEY, JSON.stringify(latest));
  await page.submit();
  assert.equal(page.event.prevented, true);
  assert.deepEqual(page.requests, [
    {
      path: "/cart/lines",
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: { ...FIELDS, cart: latest },
    },
  ]);
  assert.deepEqual(page.store(), next);
  assert.deepEqual(page.opened, ["/cart"]);
});

for (const [name, answer, message] of [
  ["a stock reject", { message: "Only 5 available" }, "Only 5 available"],
  ["a source failure", { message: NOT_CHANGED }, NOT_CHANGED],
  ["network loss", new Error("offline"), NOT_CHANGED],
  ["an answer with no cart", { plain: true }, NOT_CHANGED],
]) {
  test(`REQ-19: ${name} stays on the page and keeps the store`, async () => {
    const stored = cart([1, 4]);
    const page = await setup({ stored, answers: [answer] });
    await page.submit();
    assert.deepEqual(page.store(), stored);
    assert.deepEqual(page.opened, []);
    assert.equal(page.status.textContent, message);
    assert.equal(page.status.attributes.tabindex, "-1");
    assert.equal(page.status.focused, 1);
  });
}

test("REQ-14: data-clear on a reject clears the store (TH-01)", async () => {
  const answer = { clear: true, message: "Only 0 available" };
  const page = await setup({ stored: cart([1, 1]), answers: [answer] });
  await page.submit();
  assert.equal(page.store(), false);
});

test("REQ-19: blocked storage shows a message and sends nothing", async () => {
  const blocked = () => {
    throw new Error("SecurityError");
  };
  const page = await setup({ storage: { getItem: blocked } });
  await page.submit();
  assert.equal(page.requests.length, 0);
  assert.equal(page.status.textContent, NOT_CHANGED);
});

test("REQ-02: a double click adds one time", async () => {
  const page = await setup({ answers: [{ cart: cart([1, 2]) }] });
  page.send();
  page.send();
  await page.idle();
  await page.submit();
  assert.equal(page.requests.length, 1);
});

test("REQ-01: the form works again after a reject or a return", async () => {
  const next = { cart: cart([1, 2]) };
  const page = await setup({ answers: [{ message: "x" }, next, next] });
  await page.submit();
  await page.submit();
  page.restore(); // the Back button shows the kept page
  assert.equal(page.status.textContent, "");
  await page.submit();
  assert.equal(page.requests.length, 3);
});
