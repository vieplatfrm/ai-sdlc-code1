// The web pages (ADR-03). The routes are thin: the service has all the rules.
const express = require("express");
const { readOnly } = require("./read-only");
const { listPage, messagePage } = require("./views");

// maxAgeS: how long a browser can keep an answer (ADR-02).
function createWebRouter({ service, maxAgeS }) {
  const router = express.Router();

  const refuse = (res) => res.send(messagePage("Method not allowed"));

  readOnly(
    router,
    "/products",
    (req, res) => {
      const result = service.listProducts({ page: req.query.page });
      const found = result.status === "ok";
      res.set("Cache-Control", `public, max-age=${maxAgeS}`);
      res
        .status(found ? 200 : 404)
        .send(found ? listPage(result) : messagePage(result.message));
    },
    refuse,
  );

  return router;
}

module.exports = { createWebRouter };
