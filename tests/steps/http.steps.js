const assert = require("node:assert/strict");
const { When, Then, Before } = require("@cucumber/cucumber");
const request = require("supertest");
const { createApp } = require("../../src/app");

Before(function () {
  this.app = createApp();
});

When("I send GET to {string}", async function (path) {
  this.response = await request(this.app).get(path);
});

Then("the response status is {int}", function (status) {
  assert.equal(this.response.status, status);
});

Then("the response body has {string} equal to {string}", function (key, value) {
  assert.equal(this.response.body[key], value);
});
