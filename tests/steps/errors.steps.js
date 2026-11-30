const assert = require("node:assert/strict");
const express = require("express");
const request = require("supertest");
const { Given, When, Then } = require("@cucumber/cucumber");
const { errorHandler } = require("../../src/errors");

Given("a route that fails with a stack trace and SQL text", function () {
  const app = express();
  app.get("/fail", () => {
    throw new Error("SQLITE_ERROR near SELECT * FROM products in app.js");
  });
  app.use(errorHandler(this.logger));
  this.failingApp = app;
});

When("I send GET to the failing route", async function () {
  this.response = await request(this.failingApp).get("/fail");
});

Then("the error is logged", function () {
  assert.equal(this.logger.errors.length, 1);
  const logged = this.logger.errors[0].find((arg) => arg instanceof Error);
  assert.ok(logged, "the Error object is logged");
});
