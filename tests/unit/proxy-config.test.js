// Static checks of the proxy files. They run without Docker.
// tests/proxy checks the behavior of the running proxy (TC-57..TC-59).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const read = (name) =>
  fs
    .readFileSync(
      path.join(__dirname, "..", "..", "src", "proxy", name),
      "utf8",
    )
    .replace(/^\s*#.*$/gm, "");

test("REQ-17: the Caddy build pins Caddy and the rate limit plugin", () => {
  const file = read("Dockerfile");
  assert.match(file, /^FROM caddy:\d+\.\d+\.\d+-builder AS build$/m);
  assert.match(file, /xcaddy build v\d+\.\d+\.\d+/);
  assert.match(file, /github\.com\/mholt\/caddy-ratelimit@v\d+\.\d+\.\d+/);
  assert.match(file, /^FROM caddy:\d+\.\d+\.\d+$/m);
  const versions = file.match(/(?<=caddy:|build v)\d+\.\d+\.\d+/g);
  assert.equal(new Set(versions).size, 1);
});

test("the site is HTTPS only, with HSTS for 1 year (TH-05, TH-06)", () => {
  const file = read("Caddyfile");
  assert.match(file, /^https:\/\/\{\$SITE_ADDRESS:localhost\}\S* \{$/m);
  assert.match(file, /Strict-Transport-Security "max-age=31536000"/);
  assert.doesNotMatch(file, /auto_https|http:\/\//);
});

test("PBI 62 TC-68 REQ-08: the site address ends with the public HTTPS port", () => {
  assert.match(
    read("Caddyfile"),
    /^https:\/\/\{\$SITE_ADDRESS:localhost\}:\{\$PUBLIC_HTTPS_PORT:443\} \{$/m,
  );
});

test("the rate limit key is the address of the client (TH-04)", () => {
  const file = read("Caddyfile");
  assert.match(file, /key \{remote_host\}/);
  assert.match(file, /events \{\$RATE_LIMIT_EVENTS:600\}/);
  assert.match(file, /window \{\$RATE_LIMIT_WINDOW:1m\}/);
});

test("PBI 62 TC-68 REQ-08: the upstream is the app socket, and no proxy is trusted", () => {
  const file = read("Caddyfile");
  assert.match(file, /^\s*reverse_proxy unix\/\/run\/shoplite\/app\.sock$/m);
  assert.doesNotMatch(file, /trusted_proxies/);
});

test("REQ-17: the proxy has no cache and keeps Cache-Control", () => {
  const file = read("Caddyfile");
  assert.doesNotMatch(file, /\bcache\b|Cache-Control/i);
});

test("PBI 57 TC-47 REQ-07: the proxy has no access log of the order path (TH-07)", () => {
  // Caddy writes no access log unless a `log` directive is there.
  assert.doesNotMatch(read("Caddyfile"), /^\s*log\b/m);
});

test("PBI 57 TC-43 REQ-07: the rate limit has no path matcher, so it covers /orders (TH-09)", () => {
  const file = read("Caddyfile");
  assert.match(file, /route \{\s+rate_limit \{/);
  assert.doesNotMatch(file, /^\s*@\w+|\bpath\b/m);
});
