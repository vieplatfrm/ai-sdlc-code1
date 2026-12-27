// The checkout routes (PBI #55, T-06). They are thin: the service has the rules.
// POST /checkout/orders comes with T-07.
const express = require("express");
const { messagePage } = require("../catalog/views");
const { readOnly } = require("../catalog/read-only");
const { checkoutPage, reviewFragment } = require("./views");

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

// service: the checkout service. Errors go to the app error handler (TH-09).
function createCheckoutRouter({ service }) {
  const router = express.Router();
  router.use(safeHeaders);

  const refuse = (res) => res.send(messagePage("Method not allowed"));

  readOnly(
    router,
    "/",
    (req, res) => res.type("html").send(checkoutPage()),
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

  return router;
}

module.exports = { createCheckoutRouter };
