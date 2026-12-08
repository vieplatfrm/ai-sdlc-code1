// The thin page of the deployment base (PBI #62, REQ-16, REQ-17).
// It shows that the deployed app loads. It has no shop feature and no script.
const express = require("express");
const { html } = require("../catalog/html");
const { readOnly } = require("../catalog/read-only");
const { documentPage, messagePage } = require("../catalog/views");

// The page header has the only link to the product list.
function foundationPage() {
  return documentPage(
    "Foundation",
    html`<main>
      <h1>ShopLite is running</h1>
      <p>The deployment base works.</p>
    </main>`,
  );
}

function createFoundationRouter() {
  const router = express.Router();
  const refuse = (res) => res.send(messagePage("Method not allowed"));
  readOnly(
    router,
    "/foundation",
    (req, res) => res.send(foundationPage()),
    refuse,
  );
  return router;
}

module.exports = { createFoundationRouter, foundationPage };
