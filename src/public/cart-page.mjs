// The script of the cart page (ADR-03). It posts the stored cart, writes the
// data-cart of a success answer and puts the answer in <main>.
// It never reads an answer as markup of the live page (TH-04).
import { KEY, clearCart, readCart, writeCart } from "./cart.mjs";

const NOT_CHANGED = "Cart not changed. Try again";
const NO_SOURCE = "Prices and stock are not available";
const TOO_LARGE = 413;

export function startCartPage(window, { ttlDays }) {
  const main = window.document.querySelector("main");
  const status = () => main.querySelector('[role="status"]');
  let queue = Promise.resolve();

  const clear = () => clearCart(window.localStorage);

  // The store is read just before the request (REQ-21).
  async function post(path, fields) {
    const cart = readCart(window.localStorage, { ttlDays });
    const response = await window.fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...fields, cart }),
    });
    const text = await response.text();
    const page = new window.DOMParser().parseFromString(text, "text/html");
    const answer = page.querySelector("main");
    // An error page of the app or the proxy has no status element.
    const isCart = Boolean(answer?.querySelector('[role="status"]'));
    return { code: response.status, answer: isCart ? answer : undefined };
  }

  const swap = (answer) => main.replaceChildren(...answer.childNodes);

  function focusMessage() {
    status().setAttribute("tabindex", "-1");
    status().focus();
  }

  // A view is not a change, so it only clears the store (REQ-21, TH-01).
  async function show() {
    let { code, answer } = await post("/cart/view");
    if (code === TOO_LARGE) {
      // The server cannot read this cart, so it cannot send data-clear.
      clear();
      ({ answer } = await post("/cart/view"));
    }
    if (!answer) throw new Error("No cart in the answer");
    if (answer.hasAttribute("data-clear")) clear();
    swap(answer);
  }

  // A reject has no data-cart, so the store stays the same.
  async function change(path, fields) {
    const { answer } = await post(path, fields);
    if (!answer) throw new Error("No cart in the answer");
    const cart = answer.getAttribute("data-cart");
    if (cart) writeCart(window.localStorage, JSON.parse(cart));
    else if (answer.hasAttribute("data-clear")) clear();
    swap(answer);
    focusMessage();
  }

  // One task at a time: each request reads the result of the one before.
  function run(task, onFailure) {
    queue = queue.then(task).catch((err) => {
      window.console.error(err);
      onFailure();
    });
  }

  const say = (message) => (status().textContent = message);

  // Blocked storage is not a data source failure.
  function openFailed() {
    try {
      window.localStorage.getItem(KEY);
      say(NO_SOURCE);
    } catch {
      say(NOT_CHANGED);
    }
  }

  const open = () => run(show, openFailed);

  main.addEventListener("submit", (event) => {
    event.preventDefault();
    const form = event.target;
    const fields = Object.fromEntries(new window.FormData(form));
    run(
      () => change(form.getAttribute("action"), fields),
      () => {
        say(NOT_CHANGED);
        focusMessage();
      },
    );
  });

  // Another tab changed the store. A null key means that it cleared all.
  window.addEventListener("storage", ({ key }) => {
    if (key === KEY || key === null) open();
  });

  open();

  return { idle: () => queue };
}

// Node tests import this module. Only a browser has a document.
if (globalThis.document) {
  const script = globalThis.document.querySelector("script[data-ttl-days]");
  const ttlDays = Number(script.getAttribute("data-ttl-days"));
  startCartPage(globalThis, { ttlDays });
}
