// Unit tests of the smoke command (PBI #62 T-07, TC-19 to TC-29).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const path = require("node:path");

const SMOKE = path.join(__dirname, "../../src/deploy/smoke.js");
const smoke = require(SMOKE);

const PAGE = '<h1>ShopLite</h1><a href="/products">Products</a>';
const NAMES = ["health", "products", "cart page", "redirect", "thin page"];

// A fake shop. `over` replaces a route: path -> [status, body, headers].
function shop(over = {}) {
  const routes = {
    "/health": [200, JSON.stringify({ status: "ok" })],
    "/api/products": [200, JSON.stringify({ items: [{ id: 1 }] })],
    "/cart": [200, "<h1>Cart</h1>"],
    "/foundation": [200, PAGE],
    ...over,
  };
  return http.createServer((req, res) => {
    const [status, body, headers] = routes[req.url] || [404, "no"];
    res.writeHead(status, headers);
    res.end(body);
  });
}

function listen(server) {
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve(server.address().port)),
  );
}

// Run with a main server and a redirect server. Returns lines and code.
async function runWith(over = {}, extra = {}, redirectOver) {
  const app = shop(over);
  const appPort = await listen(app);
  const redirect = http.createServer((req, res) => {
    const [status, , headers] = redirectOver || [
      301,
      "",
      { location: `https://127.0.0.1:${appPort}/` },
    ];
    res.writeHead(status, headers);
    res.end();
  });
  const redirectPort = await listen(redirect);
  const lines = [];
  try {
    const code = await smoke.run({
      baseUrl: `http://127.0.0.1:${appPort}`,
      httpUrl: `http://127.0.0.1:${redirectPort}/`,
      out: (l) => lines.push(l),
      ...extra,
    });
    return { lines, code };
  } finally {
    app.closeAllConnections();
    redirect.closeAllConnections();
    app.close();
    redirect.close();
  }
}

test("TC-19: all checks pass, in order, exit 0", async () => {
  const { lines, code } = await runWith();
  assert.deepEqual(
    lines.map((l) => l.split(":")[0]),
    NAMES.map((n) => `PASS ${n}`),
  );
  assert.equal(code, 0);
});

test("TC-20: a new check adds one line", async () => {
  const extra = [...smoke.checks, { name: "extra", fn: async () => {} }];
  assert.equal(smoke.checks.length, 5);
  assert.deepEqual(
    smoke.checks.map((c) => c.name),
    NAMES,
  );
  const { lines } = await runWith({}, { checks: extra });
  assert.equal(lines.length, 6);
});

test("TC-21: 0 products fails only products", async () => {
  const { lines, code } = await runWith({
    "/api/products": [200, JSON.stringify({ items: [] })],
  });
  assert.equal(lines.length, 5);
  assert.match(lines[1], /^FAIL products: /);
  assert.equal(lines.filter((l) => l.startsWith("PASS")).length, 4);
  assert.equal(code, 1);
});

const BAD = [
  ["health", "health 500", { "/health": [500, "{}"] }],
  [
    "health",
    "health status not ok",
    { "/health": [200, JSON.stringify({ status: "down" })] },
  ],
  ["cart page", "cart 404", { "/cart": [404, "no"] }],
  [
    "thin page",
    "no ShopLite",
    { "/foundation": [200, '<a href="/products">p</a>'] },
  ],
  ["thin page", "0 links", { "/foundation": [200, "<h1>ShopLite</h1>"] }],
  [
    "thin page",
    "2 links",
    { "/foundation": [200, `${PAGE}<a href="/products">again</a>`] },
  ],
  ["thin page", "checkout text", { "/foundation": [200, `${PAGE} Checkout`] }],
  ["thin page", "payment text", { "/foundation": [200, `${PAGE} payment`] }],
  ["thin page", "order text", { "/foundation": [200, `${PAGE} Order`] }],
];

for (const [name, label, over] of BAD) {
  test(`TC-22: ${label} fails only ${name}`, async () => {
    const { lines, code } = await runWith(over);
    const failed = lines.filter((l) => l.startsWith("FAIL"));
    assert.equal(failed.length, 1);
    assert.match(failed[0], new RegExp(`^FAIL ${name}: `));
    assert.equal(code, 1);
  });
}

const BAD_REDIRECT = [
  ["200", [200, "", {}]],
  ["to http", [301, "", { location: "http://example.org/" }]],
  ["to another host", [301, "", { location: "https://example.org/" }]],
];

for (const [label, redirect] of BAD_REDIRECT) {
  test(`TC-22: redirect ${label} fails redirect`, async () => {
    const { lines, code } = await runWith({}, {}, redirect);
    const failed = lines.filter((l) => l.startsWith("FAIL"));
    assert.deepEqual(
      failed.map((l) => l.split(":")[0]),
      ["FAIL redirect"],
    );
    assert.equal(code, 1);
  });
}

test("TC-22: a 308 redirect to https on the same host passes", () => {
  const ok = smoke.redirectOk;
  assert.equal(ok(308, "https://demo.test/", "demo.test"), true);
  assert.equal(ok(301, "https://demo.test/", "demo.test"), true);
  assert.equal(ok(302, "https://demo.test/", "demo.test"), false);
  assert.equal(ok(301, "http://demo.test/", "demo.test"), false);
  assert.equal(ok(301, "https://other.test/", "demo.test"), false);
  assert.equal(ok(301, undefined, "demo.test"), false);
});

test("TC-23: a refused connection fails each check and all run", async () => {
  const dead = http.createServer();
  const port = await listen(dead);
  dead.close();
  const lines = [];
  const code = await smoke.run({
    baseUrl: `http://127.0.0.1:${port}`,
    httpUrl: `http://127.0.0.1:${port}/`,
    out: (l) => lines.push(l),
  });
  assert.equal(lines.length, 5);
  for (const l of lines) assert.match(l, /^FAIL [a-z ]+: .+/);
  assert.equal(code, 1);
});

test("TC-24: a server that never answers ends at the request limit", async () => {
  const hang = http.createServer(() => {});
  const port = await listen(hang);
  const lines = [];
  const start = Date.now();
  const code = await smoke.run({
    baseUrl: `http://127.0.0.1:${port}`,
    httpUrl: `http://127.0.0.1:${port}/`,
    requestMs: 100,
    totalMs: 5000,
    out: (l) => lines.push(l),
  });
  hang.closeAllConnections();
  hang.close();
  assert.ok(Date.now() - start < 2000);
  assert.equal(lines.length, 5);
  assert.ok(lines.every((l) => l.startsWith("FAIL")));
  assert.equal(code, 1);
});

test("TC-25: the run stops at the total limit", async () => {
  const slow = http.createServer((req, res) => {
    setTimeout(() => {
      res.writeHead(200);
      res.end("{}");
    }, 60);
  });
  const port = await listen(slow);
  const lines = [];
  const start = Date.now();
  const code = await smoke.run({
    baseUrl: `http://127.0.0.1:${port}`,
    httpUrl: `http://127.0.0.1:${port}/`,
    requestMs: 1000,
    totalMs: 150,
    out: (l) => lines.push(l),
  });
  slow.closeAllConnections();
  slow.close();
  assert.ok(Date.now() - start < 1000);
  assert.equal(lines.length, 5);
  assert.ok(lines.some((l) => /time limit/i.test(l)));
  assert.ok(lines.every((l) => l.startsWith("FAIL")));
  assert.equal(code, 1);
});
