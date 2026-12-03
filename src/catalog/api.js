// The JSON API (ADR-03). The routes are thin: the service has all the rules.
const express = require("express");

// maxAgeS: how long a browser can keep an answer (ADR-02).
function createApiRouter({ service, maxAgeS }) {
  const router = express.Router();

  // Only an answer from the service gets the header. An error page does not.
  function send(res, status, body) {
    res.set("Cache-Control", `public, max-age=${maxAgeS}`);
    res.status(status).json(body);
  }

  function sendResult(res, { status, ...body }) {
    send(res, status === "ok" ? 200 : 404, body);
  }

  // Express uses the GET handler for HEAD also. All other methods get 405 (TH-08).
  function readOnly(path, handler) {
    router
      .route(path)
      .get(handler)
      .all((req, res) => {
        res.set("Allow", "GET, HEAD");
        res.status(405).json({ message: "Method not allowed" });
      });
  }

  readOnly("/products", (req, res) => {
    const { page, category } = req.query;
    sendResult(res, service.listProducts({ page, category }));
  });

  readOnly("/products/:id", (req, res) => {
    const result = service.getProduct(req.params.id);
    if (result.status === "ok") send(res, 200, result.product);
    else sendResult(res, result);
  });

  readOnly("/categories", (req, res) => {
    send(res, 200, { categories: service.listCategories() });
  });

  return router;
}

module.exports = { createApiRouter };
