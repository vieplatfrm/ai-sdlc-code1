const assert = require("node:assert/strict");
const { When, Then, Before } = require("@cucumber/cucumber");
const request = require("supertest");
const { createApp } = require("../../src/app");
const { loadConfig } = require("../../src/config");

function recordingLogger() {
  const errors = [];
  return { errors, error: (...args) => errors.push(args) };
}

Before(function () {
  this.logger = recordingLogger();
  this.app = createApp({ config: loadConfig({}), logger: this.logger });
});

When("I send GET to {string}", async function (path) {
  this.response = await request(this.app).get(path);
});

When(
  "I send POST to {string} with the body {string}",
  async function (path, body) {
    this.response = await request(this.app)
      .post(path)
      .set("Content-Type", "application/json")
      .send(body);
  },
);

Then("the response status is {int}", function (status) {
  assert.equal(this.response.status, status);
});

Then("the response body has {string} equal to {string}", function (key, value) {
  assert.equal(this.response.body[key], value);
});

Then("the response body contains {string}", function (text) {
  assert.ok(this.response.text.includes(text), this.response.text);
});

Then("the response body does not contain {string}", function (text) {
  assert.ok(!this.response.text.includes(text), this.response.text);
});

Then(
  "the response header {string} contains {string}",
  function (name, text) {
    const value = this.response.headers[name.toLowerCase()] || "";
    assert.ok(value.includes(text), `${name}: ${value}`);
  },
);
