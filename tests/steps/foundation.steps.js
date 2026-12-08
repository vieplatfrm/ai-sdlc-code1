// Steps for the thin page /foundation (PBI #62). The GET step is in http.steps.js.
const assert = require("node:assert/strict");
const { Then } = require("@cucumber/cucumber");

Then("the page has {int} link(s) to the product list", function (count) {
  const links = this.response.text.match(/href="\/products"/g) || [];
  assert.equal(links.length, count);
});

Then("the page has 0 checkout, payment or order elements", function () {
  const page = this.response.text;
  const text = page.replace(/<[^>]*>/g, " ");
  assert.doesNotMatch(text, /checkout|payment|order/i);
  assert.doesNotMatch(page, /(?:href|action)="[^"]*(checkout|payment|order)/i);
  assert.doesNotMatch(page, /<form|<script/i);
});
