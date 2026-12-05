// The web pages (ADR-03). The routes are thin: the service has all the rules.
const express = require("express");
const { readOnly } = require("./read-only");
const { listPage, productPage, messagePage } = require("./views");

// maxAgeS: how long a browser can keep an answer (ADR-02).
// cartTtlDays: CART_TTL_DAYS, for the add form of the product page.
function createWebRouter({ service, maxAgeS, cartTtlDays }) {
  const router = express.Router();

  const refuse = (res) => res.send(messagePage("Method not allowed"));

  // Only an answer from the service gets the header. An error page does not.
  function send(res, result, page) {
    const found = result.status === "ok";
    res.set("Cache-Control", `public, max-age=${maxAgeS}`);
    res
      .status(found ? 200 : 404)
      .send(found ? page(result) : messagePage(result.message));
  }

  const route = (path, handler) => readOnly(router, path, handler, refuse);

  route("/products", (req, res) => {
    const { page, category } = req.query;
    const result = service.listProducts({ page, category });
    send(res, result, (list) =>
      listPage({ ...list, category, categories: service.listCategories() }),
    );
  });

  route("/products/:id", (req, res) => {
    // This page runs the script that reads the cart store (TH-03).
    res.set("Content-Security-Policy", "script-src 'self'");
    const result = service.getProduct(req.params.id);
    send(res, result, ({ product }) => productPage(product, cartTtlDays));
  });

  return router;
}

module.exports = { createWebRouter };
