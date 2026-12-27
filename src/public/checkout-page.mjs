// The script of the checkout page (PBI #55, T-08). It posts the stored cart for
// the review, sends the delivery form and clears the cart after an order.
// It puts only parsed answer nodes in the page, never answer text (TH-02).
import { clearCart, readCart } from "./cart.mjs";

const NOT_PLACED = "Order not placed. Try again";
const FIELDS = ["fullName", "street", "city", "postalCode", "country"];
const BAD_REQUEST = 400;

// 16 random bytes in base64url: 22 characters, 128 bits (REQ-13).
export function newToken(crypto, btoa = globalThis.btoa) {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const text = String.fromCharCode(...bytes);
  return btoa(text).replaceAll("+", "-").replaceAll("/", "_").slice(0, 22);
}

export function startCheckoutPage(window, { ttlDays }) {
  const { document } = window;
  // One token for one page. A retry after an error reuses it (REQ-13).
  const token = newToken(window.crypto);
  const form = document.querySelector("#delivery");
  const send = form.querySelector('button[type="submit"]');
  let queue = Promise.resolve();
  // The total of the last review or price refusal, in minor units (REQ-12).
  let seenTotal;

  // The store holds [id, quantity] pairs. The checkout routes take objects.
  const storedCart = () =>
    readCart(window.localStorage, { ttlDays }).lines.map(
      ([productId, quantity]) => ({ productId, quantity }),
    );

  async function post(path, body) {
    const response = await window.fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return { code: response.status, text: await response.text() };
  }

  // Swaps the #review of the page for the one of the answer.
  function show(text, selector = "#review") {
    const page = new window.DOMParser().parseFromString(text, "text/html");
    const found = page.querySelector(selector);
    if (!found) return undefined;
    const fresh = document.adoptNode(found);
    const minor = fresh.getAttribute("data-total-minor");
    if (minor !== null && Number.isSafeInteger(Number(minor))) {
      seenTotal = Number(minor);
    }
    document.querySelector("#review, #confirmation").replaceWith(fresh);
    return fresh;
  }

  function say(message) {
    const alert = document.createElement("p");
    alert.setAttribute("role", "alert");
    alert.textContent = message;
    const review = document.createElement("div");
    review.id = "review";
    review.append(alert);
    document.querySelector("#review, #confirmation").replaceWith(review);
    alert.setAttribute("tabindex", "-1");
    alert.focus();
  }

  function focusMessage(fresh) {
    const message = fresh.querySelector('[role="alert"], [role="status"]');
    message?.setAttribute("tabindex", "-1");
    message?.focus();
  }

  async function open() {
    const { text } = await post("/checkout/view", { cart: storedCart() });
    const review = show(text);
    if (!review) throw new Error("No review in the answer");
    form.hidden = !review.hasAttribute("data-can-place");
  }

  function clearErrors() {
    for (const error of form.querySelectorAll(".error")) error.remove();
    for (const input of form.querySelectorAll("input")) {
      input.removeAttribute("aria-describedby");
      input.removeAttribute("aria-invalid");
    }
  }

  // Each message sits at its field and the field points to it (REQ-04, REQ-05).
  // The values stay in the inputs.
  function showFieldErrors(errors) {
    clearErrors();
    let first;
    for (const name of FIELDS.filter((field) => errors[field])) {
      const input = form.querySelector(`[name="${name}"]`);
      const error = document.createElement("p");
      error.className = "error";
      error.id = `${name}-error`;
      error.textContent = errors[name];
      input.after(error);
      input.setAttribute("aria-describedby", error.id);
      input.setAttribute("aria-invalid", "true");
      first ??= input;
    }
    first?.focus();
  }

  async function place() {
    clearErrors();
    const delivery = Object.fromEntries(
      FIELDS.map((name) => [
        name,
        form.querySelector(`[name="${name}"]`).value,
      ]),
    );
    const { code, text } = await post("/checkout/orders", {
      cart: storedCart(),
      delivery,
      token,
      seenTotal,
    });
    if (code === BAD_REQUEST) {
      const { errors } = JSON.parse(text);
      return errors ? showFieldErrors(errors) : say(NOT_PLACED);
    }
    const confirmation = show(text, "#confirmation");
    if (confirmation) {
      // The order exists, so the cart is spent (REQ-14).
      clearCart(window.localStorage);
      form.hidden = true;
      return (
        confirmation.setAttribute("tabindex", "-1"),
        confirmation.focus()
      );
    }
    // A refusal keeps the cart and the typed values (REQ-15).
    const refusal = show(text);
    if (!refusal) return say(NOT_PLACED);
    return focusMessage(refusal);
  }

  // One task at a time. A failed task shows a message and keeps the cart.
  function run(task) {
    queue = queue.then(task).catch((err) => {
      window.console.error(err);
      say(NOT_PLACED);
    });
    return queue;
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    // One request at a time, and none after the order is placed (REQ-13).
    if (send.disabled || form.hidden) return;
    send.disabled = true;
    run(place).finally(() => (send.disabled = false));
  });

  document.querySelector("noscript")?.remove();
  run(open);

  return { idle: () => queue };
}

// Node tests import this module. Only a browser has a document.
if (globalThis.document) {
  const script = globalThis.document.querySelector("script[data-ttl-days]");
  const ttlDays = Number(script.getAttribute("data-ttl-days"));
  startCheckoutPage(globalThis, { ttlDays });
}
