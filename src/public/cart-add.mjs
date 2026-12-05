// The script of the product page (ADR-03). It adds the product to the stored
// cart and opens the cart page. A reject shows its message on this page.
// It reads only text and data from an answer, never markup (TH-04).
import { clearCart, readCart, writeCart } from "./cart.mjs";

const NOT_CHANGED = "Cart not changed. Try again";
const CART_PATH = "/cart";

export function startAddForm(window, { ttlDays }) {
  const form = window.document.querySelector("form.add");
  const status = window.document.querySelector('[role="status"]');
  // One add at a time, so that a double click adds one time.
  let busy = false;
  let task = Promise.resolve();

  function say(message) {
    status.textContent = message;
    status.setAttribute("tabindex", "-1");
    status.focus();
  }

  // The store is read just before the request (REQ-21).
  async function add() {
    const cart = readCart(window.localStorage, { ttlDays });
    const fields = Object.fromEntries(new window.FormData(form));
    const response = await window.fetch(form.getAttribute("action"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...fields, cart }),
    });
    const text = await response.text();
    const page = new window.DOMParser().parseFromString(text, "text/html");
    const answer = page.querySelector("main");
    // An error page of the app or the proxy has no status element.
    const message = answer?.querySelector('[role="status"]');
    if (!message) throw new Error("No cart in the answer");
    const next = answer.getAttribute("data-cart");
    if (next) {
      writeCart(window.localStorage, JSON.parse(next));
      window.location.assign(CART_PATH);
      return;
    }
    // A reject has no data-cart, so the store stays the same.
    if (answer.hasAttribute("data-clear")) clearCart(window.localStorage);
    say(message.textContent.trim());
    busy = false;
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (busy) return;
    busy = true;
    // An empty status lets a screen reader read the same message again.
    status.textContent = "";
    task = add().catch((err) => {
      window.console.error(err);
      say(NOT_CHANGED);
      busy = false;
    });
  });

  // The Back button can show the page as it was when it opened the cart.
  window.addEventListener("pageshow", ({ persisted }) => {
    if (!persisted) return;
    busy = false;
    status.textContent = "";
  });

  form.querySelector("button").disabled = false;

  return { idle: () => task };
}

// Node tests import this module. Only a browser has a document.
if (globalThis.document) {
  const script = globalThis.document.querySelector("script[data-ttl-days]");
  const ttlDays = Number(script.getAttribute("data-ttl-days"));
  startAddForm(globalThis, { ttlDays });
}
