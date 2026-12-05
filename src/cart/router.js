// The cart routes (ADR-03). They are thin: the service has all the rules.
const express = require("express");
const { cartMain, cartPage } = require("./views");

const BODY_LIMIT_BYTES = 4096; // TH-01, TH-05

// No cache keeps a cart (TH-07). No third-party or inline script (TH-03).
function safeHeaders(req, res, next) {
  res.set("Cache-Control", "no-store");
  res.set("Content-Security-Policy", "script-src 'self'");
  next();
}

// The parser skips other content types, so reject them first (TH-01).
function jsonOnly(req, res, next) {
  if (req.is("application/json")) return next();
  const error = new Error("The cart accepts only application/json");
  next(Object.assign(error, { status: 415 }));
}

const jsonBody = [jsonOnly, express.json({ limit: BODY_LIMIT_BYTES })];

// service: the cart service. Errors go to the app error handler (TH-08).
function createCartRouter({ service }) {
  const router = express.Router();
  router.use(safeHeaders);

  router.get("/", (req, res) => {
    res.type("html").send(cartPage());
  });

  // A view always answers 200, also when the source fails (REQ-20).
  router.post("/view", jsonBody, async (req, res, next) => {
    try {
      const result = await service.view({ cart: req.body.cart });
      res.type("html").send(cartMain(result));
    } catch (err) {
      next(err);
    }
  });

  return router;
}

module.exports = { createCartRouter };
