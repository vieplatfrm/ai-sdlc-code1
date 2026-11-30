const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { Given, When, Then, Before } = require("@cucumber/cucumber");
const { loadConfig, ConfigError } = require("../../src/config");

const SERVER = path.join(__dirname, "..", "..", "src", "server.js");

Before(function () {
  this.env = {};
  this.config = undefined;
  this.configError = undefined;
});

Given("no configuration variables are set", function () {
  this.env = {};
});

Given("the variable {string} is {string}", function (name, value) {
  this.env[name] = value;
});

When("the app loads its configuration", function () {
  try {
    this.config = loadConfig(this.env);
  } catch (err) {
    this.configError = err;
  }
});

Then("the setting {string} is {int}", function (key, value) {
  assert.ifError(this.configError);
  assert.equal(this.config[key], value);
});

Then("the setting {string} is {string}", function (key, value) {
  assert.ifError(this.configError);
  assert.equal(this.config[key], value);
});

Then("the configuration fails for {string}", function (name) {
  assert.ok(this.configError instanceof ConfigError, "expected ConfigError");
  assert.match(this.configError.message, new RegExp(name));
});

Then("the configuration result is {string}", function (result) {
  if (result === "ok") {
    assert.ifError(this.configError);
    assert.ok(Object.isFrozen(this.config));
  } else {
    assert.ok(this.configError instanceof ConfigError, "expected ConfigError");
  }
});

When(
  "I start the server with {string} set to {string}",
  function (name, value) {
    this.server = spawnSync(process.execPath, [SERVER], {
      env: { ...process.env, PORT: "0", [name]: value },
      encoding: "utf8",
      timeout: 10000,
    });
  },
);

Then("the server process stops with a failure code", function () {
  assert.equal(this.server.signal, null, "server did not stop by itself");
  assert.notEqual(this.server.status, 0);
});

Then("the server error output names {string}", function (name) {
  assert.match(this.server.stderr, new RegExp(name));
});
