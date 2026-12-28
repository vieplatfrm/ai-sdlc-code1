// The order route (PBI #57, T-05): GET /orders/:reference. It is thin: the
// service has the rules. Every answer has the privacy headers (REQ-11, TH-06).
const express = require("express");
const { readOnly } = require("../catalog/read-only");
const { errorPage, notFoundPage, orderPage } = require("./views");

// Never cache the page. Keep it out of search engines and referrers.
function privacyHeaders(req, res, next) {
  res.set("Cache-Control", "no-store");
  res.set("X-Robots-Tag", "noindex");
  res.set("Referrer-Policy", "no-referrer");
  next();
}

// service: { viewOrder({reference}) }. The router never logs the reference (TH-07).
function createOrdersRouter({ service }) {
  const router = express.Router();
  router.use(privacyHeaders);

  readOnly(
    router,
    "/:reference",
    (req, res) => {
      const result = service.viewOrder({ reference: req.params.reference });
      res.type("html");
      if (result.status === 200) return res.send(orderPage(result.order));
      if (result.status === 404) return res.status(404).send(notFoundPage());
      return res.status(503).send(errorPage());
    },
    (res) => res.type("html").send(notAllowedPage()),
  );

  return router;
}

// One fixed page, like the 404 page. It takes no input.
function notAllowedPage() {
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Method not allowed</title></head><body><h1>Method not allowed</h1></body></html>\n';
}

module.exports = { createOrdersRouter };
