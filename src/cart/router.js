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

// The HTTP status of each service result (ADR-03).
const STATUS = {
  ok: 200,
  invalid: 400,
  not_found: 404,
  full: 409,
  stock: 409,
  unavailable: 503,
};

// action: one call of the cart service for the request.
function answerWith(action) {
  return async (req, res, next) => {
    try {
      const result = await action(req);
      res.status(STATUS[result.status]).type("html").send(cartMain(result));
    } catch (err) {
      next(err);
    }
  };
}

// service: the cart service. ttlDays: CART_TTL_DAYS (REQ-05). Errors go to the app error handler (TH-08).
function createCartRouter({ service, ttlDays }) {
  const router = express.Router();
  router.use(safeHeaders);

  router.get("/", (req, res) => {
    res.type("html").send(cartPage(ttlDays));
  });

  // A view always answers 200, also when the source fails (REQ-20).
  router.post(
    "/view",
    jsonBody,
    answerWith(({ body }) => service.view({ cart: body.cart })),
  );

  // The changes. A reject gives a result with no cart, so no data-cart.
  router.post(
    "/lines",
    jsonBody,
    answerWith(({ body }) => {
      const { cart, productId, quantity } = body;
      return service.add({ cart, productId, quantity });
    }),
  );

  router.post(
    "/lines/:productId",
    jsonBody,
    answerWith(({ body, params }) => {
      const { cart, quantity } = body;
      return service.setQuantity({
        cart,
        productId: params.productId,
        quantity,
      });
    }),
  );

  router.post(
    "/lines/:productId/delete",
    jsonBody,
    answerWith(({ body, params }) =>
      service.remove({ cart: body.cart, productId: params.productId }),
    ),
  );

  return router;
}

module.exports = { createCartRouter };
