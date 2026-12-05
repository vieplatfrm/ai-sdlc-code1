// The cart page script. The window, the server and the storage are fakes.
const test = require("node:test");
const assert = require("node:assert/strict");

const KEY = "shoplite.cart";
const NOT_CHANGED = "Cart not changed. Try again";
const NO_SOURCE = "Prices and stock are not available";
const nowS = () => Math.floor(Date.now() / 1000);
const cart = (...lines) => ({ v: 1, changed: nowS(), lines });

// A fake <main>. `data` stands for the attributes of a server answer.
function fakeMain(data) {
  const status = {
    textContent: data.message ?? "",
    attributes: {},
    focused: 0,
    setAttribute: (name, value) => (status.attributes[name] = value),
    focus: () => (status.focused += 1),
  };
  return {
    status,
    childNodes: [data],
    getAttribute: () => (data.cart ? JSON.stringify(data.cart) : null),
    hasAttribute: () => Boolean(data.clear),
    querySelector: () => (data.plain ? null : status),
  };
}

// answers: one for each request. An Error is a network failure.
async function setup({ stored, answers = [{}], storage } = {}) {
  const items = new Map(stored ? [[KEY, JSON.stringify(stored)]] : []);
  const requests = [];
  const listeners = {};
  const page = fakeMain({});
  let shown = {};
  page.replaceChildren = (data) => {
    shown = data;
    page.status.textContent = data.message ?? "";
  };
  page.addEventListener = (type, listener) => (listeners[type] = listener);
  const window = {
    console: { error() {} },
    document: { querySelector: () => page },
    addEventListener: (type, listener) => (listeners[type] = listener),
    localStorage: storage ?? {
      getItem: (key) => items.get(key) ?? null,
      setItem: (key, value) => items.set(key, value),
      removeItem: (key) => items.delete(key),
    },
    FormData: class {
      constructor(form) {
        return Object.entries(form.fields);
      }
    },
    DOMParser: class {
      parseFromString(data) {
        return { querySelector: () => fakeMain(data) };
      }
    },
    async fetch(path, { method, headers, body }) {
      requests.push({ path, method, headers, body: JSON.parse(body) });
      const answer = answers.shift() ?? {};
      if (answer instanceof Error) throw answer;
      return { status: answer.code ?? 200, text: async () => answer };
    },
  };
  const { startCartPage } = await import("../../src/public/cart-page.mjs");
  const app = startCartPage(window, { ttlDays: 30 });
  await app.idle();

  async function submit(action, fields = {}) {
    let prevented = false;
    listeners.submit({
      target: { getAttribute: () => action, fields },
      preventDefault: () => (prevented = true),
    });
    await app.idle();
    return prevented;
  }

  async function storageEvent(key) {
    listeners.storage({ key });
    await app.idle();
  }

  const store = () => items.has(KEY) && JSON.parse(items.get(KEY));
  const view = () => ({ shown, status: page.status });
  return { items, requests, submit, storageEvent, store, view };
}

test("REQ-04: the page opens with the stored cart", async () => {
  const stored = cart([1, 2]);
  const answer = { cart: stored };
  const { requests, view } = await setup({ stored, answers: [answer] });
  assert.deepEqual(requests, [
    {
      path: "/cart/view",
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: { cart: stored },
    },
  ]);
  assert.equal(view().shown, answer);
  assert.equal(view().status.focused, 0);
});

test("REQ-05: an old cart is cleared and an empty cart is sent", async () => {
  const stored = { v: 1, changed: nowS() - 30 * 86400, lines: [[1, 2]] };
  const { requests, store } = await setup({ stored });
  assert.deepEqual(requests[0].body.cart.lines, []);
  assert.equal(store(), false);
});

test("REQ-05: data-clear clears the store (TH-01)", async () => {
  const { store } = await setup({
    stored: cart([1, 2]),
    answers: [{ clear: true }],
  });
  assert.equal(store(), false);
});

test("REQ-21: a view does not write the store", async () => {
  const stored = cart([1, 2]);
  const { store } = await setup({
    stored,
    answers: [{ cart: cart([9, 9]) }],
  });
  assert.deepEqual(store(), stored);
});

test("REQ-05: a stored cart too large to send is cleared (TH-01)", async () => {
  const { requests, store } = await setup({
    stored: cart([1, 2]),
    answers: [{ code: 413, plain: true }, {}],
  });
  assert.deepEqual(requests[1].body.cart.lines, []);
  assert.equal(store(), false);
});

test("REQ-22: a form sends its fields with the latest cart", async () => {
  const next = cart([1, 5]);
  const { items, requests, submit, store, view } = await setup({
    stored: cart([1, 2]),
    answers: [{}, { cart: next }],
  });
  // Another tab writes the store after this page opened (REQ-21).
  const latest = cart([1, 2], [2, 1]);
  items.set(KEY, JSON.stringify(latest));
  assert.equal(await submit("/cart/lines/1", { quantity: "5" }), true);
  assert.equal(requests[1].path, "/cart/lines/1");
  assert.deepEqual(requests[1].body, { quantity: "5", cart: latest });
  assert.deepEqual(store(), next);
  assert.deepEqual(view().shown, { cart: next });
  assert.equal(view().status.attributes.tabindex, "-1");
  assert.equal(view().status.focused, 1);
});

test("REQ-21: two quick changes run one after the other", async () => {
  const first = cart([1, 3]);
  const { requests, submit } = await setup({
    stored: cart([1, 2]),
    answers: [{}, { cart: first }, {}],
  });
  const one = submit("/cart/lines/1", { quantity: "3" });
  const two = submit("/cart/lines/1/delete");
  await Promise.all([one, two]);
  assert.deepEqual(requests[2].body.cart, first);
});

test("REQ-22: a reject shows the answer and keeps the store", async () => {
  const stored = cart([1, 2]);
  const reject = { code: 409, message: "Only 5 available" };
  const { submit, store, view } = await setup({
    stored,
    answers: [{}, reject],
  });
  await submit("/cart/lines/1", { quantity: "6" });
  assert.deepEqual(store(), stored);
  assert.equal(view().shown, reject);
  assert.equal(view().status.focused, 1);
});

for (const [name, answer] of [
  ["network loss", new Error("offline")],
  ["an answer with no cart", { code: 429, plain: true }],
]) {
  test(`REQ-22: ${name} on a change keeps the cart`, async () => {
    const stored = cart([1, 2]);
    const { submit, store, view } = await setup({
      stored,
      answers: [{}, answer],
    });
    await submit("/cart/lines/1/delete");
    assert.deepEqual(store(), stored);
    assert.equal(view().status.textContent, NOT_CHANGED);
    assert.equal(view().status.focused, 1);
  });

  test(`REQ-04: ${name} on open shows a message`, async () => {
    const stored = cart([1, 2]);
    const { store, view } = await setup({ stored, answers: [answer] });
    assert.deepEqual(store(), stored);
    assert.equal(view().status.textContent, NO_SOURCE);
  });
}

test("REQ-04: blocked storage shows a message and sends nothing", async () => {
  const blocked = () => {
    throw new Error("SecurityError");
  };
  const { requests, view } = await setup({ storage: { getItem: blocked } });
  assert.equal(requests.length, 0);
  assert.equal(view().status.textContent, NOT_CHANGED);
});

test("REQ-21: a change in another tab shows the latest cart", async () => {
  const { requests, storageEvent, view } = await setup({
    stored: cart([1, 2]),
  });
  await storageEvent("other");
  assert.equal(requests.length, 1);
  await storageEvent(KEY);
  await storageEvent(null); // the other tab cleared all storage
  assert.equal(requests.length, 3);
  assert.equal(view().status.focused, 0);
});
