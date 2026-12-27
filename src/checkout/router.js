// The checkout routes (PBI #55, T-06). They are thin: the service has the rules.
const express = require("express");
const { messagePage } = require("../catalog/views");
const { readOnly } = require("../catalog/read-only");
const { parseDelivery, FIELDS } = require("./input");
const {
  checkoutPage,
  confirmationFragment,
  refusalFragment,
  reviewFragment,
} = require("./views");

const BODY_LIMIT_BYTES = 4096; // TH-08

// No cache keeps delivery details out of caches (TH-06). No inline script (TH-02).
function safeHeaders(req, res, next) {
  res.set("Cache-Control", "no-store");
  res.set("Content-Security-Policy", "script-src 'self'");
  next();
}

// A form type gives 415. A cross-site form post cannot send JSON (TH-07).
function jsonOnly(req, res, next) {
  if (req.is("application/json")) return next();
  const error = new Error("Checkout accepts only application/json");
  next(Object.assign(error, { status: 415 }));
}

const jsonBody = [jsonOnly, express.json({ limit: BODY_LIMIT_BYTES })];

const TOKEN_SHAPE = /^[A-Za-z0-9_-]{22}$/; // 128 bits in base64url (REQ-13)
const isId = (value) => Number.isSafeInteger(value) && value >= 1;
const isObject = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const onlyKeys = (value, keys) =>
  Object.keys(value).every((key) => keys.includes(key));

// Checks the shape of the place body. Gives a text for a bad shape (TH-01).
function shapeError(body, maxLines) {
  if (
    !isObject(body) ||
    !onlyKeys(body, ["cart", "delivery", "token", "seenTotal"])
  ) {
    return "The order has a wrong shape";
  }
  const { cart, delivery, token, seenTotal } = body;
  if (!Array.isArray(cart) || cart.length > maxLines) return "Wrong cart";
  for (const line of cart) {
    if (
      !isObject(line) ||
      !onlyKeys(line, ["productId", "quantity", "price", "priceMinor"])
    ) {
      return "Wrong cart line";
    }
    if (!isId(line.productId) || !isId(line.quantity)) return "Wrong cart line";
  }
  if (!isObject(delivery) || !onlyKeys(delivery, FIELDS))
    return "Wrong delivery";
  if (typeof token !== "string" || !TOKEN_SHAPE.test(token))
    return "Wrong token";
  if (seenTotal !== undefined && !Number.isSafeInteger(seenTotal)) {
    return "Wrong total";
  }
  return null;
}

const STATUS = {
  placed: 200,
  empty: 409,
  gone: 409,
  stock: 409,
  price_changed: 409,
  error: 503,
};

// service: the checkout service. Errors go to the app error handler (TH-09).
function createCheckoutRouter({ service, maxLines = 50, ttlDays = 30 }) {
  const router = express.Router();
  router.use(safeHeaders);

  const refuse = (res) => res.send(messagePage("Method not allowed"));

  readOnly(
    router,
    "/",
    (req, res) => res.type("html").send(checkoutPage(ttlDays)),
    refuse,
  );

  // A view always answers 200, also for an empty cart or a source failure.
  router
    .route("/view")
    .post(jsonBody, async (req, res, next) => {
      try {
        const result = await service.view({ cart: req.body?.cart });
        res.type("html").send(reviewFragment(result));
      } catch (err) {
        next(err);
      }
    })
    .all((req, res) => {
      res.set("Allow", "POST");
      refuse(res.status(405));
    });

  // 400 gives JSON with a message for each bad field and the values (REQ-05).
  // Other answers are HTML fragments for the page script.
  router
    .route("/orders")
    .post(jsonBody, async (req, res, next) => {
      try {
        const bad = shapeError(req.body, maxLines);
        if (bad) return res.status(400).json({ error: bad });
        const parsed = parseDelivery(req.body.delivery);
        if (parsed.errors) {
          return res
            .status(400)
            .json({ errors: parsed.errors, values: req.body.delivery });
        }
        const { cart, token, seenTotal } = req.body;
        const result = await service.place({
          cart,
          delivery: parsed.delivery,
          token,
          seenTotal,
        });
        const show =
          result.status === "placed" ? confirmationFragment : refusalFragment;
        res
          .status(STATUS[result.status] ?? 503)
          .type("html")
          .send(show(result));
      } catch (err) {
        next(err);
      }
    })
    .all((req, res) => {
      res.set("Allow", "POST");
      refuse(res.status(405));
    });

  return router;
}

module.exports = { createCheckoutRouter };
