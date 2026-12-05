// Cart settings, checked at start.
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { loadConfig, ConfigError } = require("../../src/config");

const SERVER = path.join(__dirname, "..", "..", "src", "server.js");

const SETTINGS = [
  ["CART_MAX_LINES", "cartMaxLines", 50, "REQ-06"],
  ["CART_TTL_DAYS", "cartTtlDays", 30, "REQ-05"],
  ["CART_SOURCE_TIMEOUT_MS", "cartSourceTimeoutMs", 3000, "REQ-19"],
];

for (const [name, key, fallback, req] of SETTINGS) {
  test(`TC-09 ${req}: ${name} has a default and takes a new value`, () => {
    assert.equal(loadConfig({})[key], fallback);
    for (const value of [1, 10, 2147483647]) {
      assert.equal(loadConfig({ [name]: String(value) })[key], value);
    }
  });

  test(`TC-09 ${req}: a bad ${name} stops the configuration`, () => {
    for (const value of ["0", "-1", "abc", "", "1.5", "2147483648"]) {
      assert.throws(
        () => loadConfig({ [name]: value }),
        (err) => err instanceof ConfigError && err.message.includes(name),
        `value "${value}"`,
      );
    }
  });

  test(`TC-09 ${req}: the server does not start with a bad ${name}`, () => {
    const server = spawnSync(process.execPath, [SERVER], {
      env: { ...process.env, PORT: "0", [name]: "0" },
      encoding: "utf8",
      timeout: 10000,
    });
    assert.equal(server.status, 1);
    assert.match(server.stderr, new RegExp(name));
  });
}
