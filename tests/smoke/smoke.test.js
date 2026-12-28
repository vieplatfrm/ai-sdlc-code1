// Unit tests of the smoke command (PBI #62 T-07, TC-19 to TC-29).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const https = require("node:https");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn, execFileSync } = require("node:child_process");

const SMOKE = path.join(__dirname, "../../src/deploy/smoke.js");
const smoke = require(SMOKE);

const PAGE = '<h1>ShopLite</h1><a href="/products">Products</a>';
const NAMES = [
  "health",
  "products",
  "cart page",
  "checkout page",
  "redirect",
  "thin page",
  "order page",
];

const PRIVACY = {
  "cache-control": "no-store",
  "x-robots-tag": "noindex",
  "referrer-policy": "no-referrer",
};
const ORDER_404 = [404, "<h1>Order not found</h1>", PRIVACY];

// A fake shop. `over` replaces a route: path -> [status, body, headers].
function shop(over = {}) {
  const routes = {
    "/health": [200, JSON.stringify({ status: "ok" })],
    "/api/products": [200, JSON.stringify({ products: [{ id: 1 }] })],
    "/cart": [200, "<h1>Cart</h1>"],
    "/checkout": [200, "<h1>Checkout</h1>"],
    "/foundation": [200, PAGE],
    order: ORDER_404,
    ...over,
  };
  return http.createServer((req, res) => {
    const [status, body, headers] =
      routes[req.url] ||
      (req.url.startsWith("/orders/") ? routes.order : [404, "no"]);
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
  assert.equal(smoke.checks.length, 7);
  assert.deepEqual(
    smoke.checks.map((c) => c.name),
    NAMES,
  );
  const { lines } = await runWith({}, { checks: extra });
  assert.equal(lines.length, 8);
});

test("TC-21: 0 products fails only products", async () => {
  const { lines, code } = await runWith({
    "/api/products": [200, JSON.stringify({ products: [] })],
  });
  assert.equal(lines.length, 7);
  assert.match(lines[1], /^FAIL products: /);
  assert.equal(lines.filter((l) => l.startsWith("PASS")).length, 6);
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
  ["checkout page", "checkout 404", { "/checkout": [404, "no"] }],
  ["checkout page", "checkout 500", { "/checkout": [500, "no"] }],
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
  assert.equal(lines.length, 7);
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
  assert.equal(lines.length, 7);
  assert.ok(lines.every((l) => l.startsWith("FAIL")));
  assert.equal(code, 1);
});

// A temporary HOME. `file` is the text of its host file, if there is one.
function tempHome(t, file) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "home-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  if (file !== undefined) {
    const dir = path.join(home, ".config", "shoplite");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "demo.env"), file);
  }
  return home;
}

const FILE = [
  "# host values",
  "HTTP_PORT=8080 # moved",
  'export HTTPS_PORT="8443"',
  "",
].join("\r\n");

const PORTS = [
  [
    "the environment wins over the file",
    FILE,
    { HTTP_PORT: "9080", HTTPS_PORT: "9443" },
    { http: "9080", https: "9443" },
  ],
  ["file only", FILE, {}, { http: "8080", https: "8443" }],
  [
    "single quotes, and the last line wins",
    "HTTP_PORT=1\nHTTP_PORT='8081'\n#HTTPS_PORT=2\n",
    {},
    { http: "8081", https: "8443" },
  ],
  ["no file", undefined, {}, { http: "8080", https: "8443" }],
  [
    "an empty environment value gives the default, as in Compose",
    "HTTP_PORT=9080\nHTTPS_PORT=9443\n",
    { HTTP_PORT: "", HTTPS_PORT: "" },
    { http: "8080", https: "8443" },
  ],
];

for (const [label, file, values, want] of PORTS) {
  test(`TC-70: ports, ${label}`, (t) => {
    const HOME = tempHome(t, file);
    assert.deepEqual(smoke.hostPorts({ HOME, ...values }), want);
  });
}

// With no variable and no host file, smoke must call the ports that Compose
// publishes. No request leaves the test: the fake check only reads the URLs.
test("TC-70: with no variable and no host file, smoke calls 8080 and 8443", async (t) => {
  const called = [];
  const check = {
    name: "urls",
    fn: async ({ url, httpUrl }) => called.push(httpUrl, url("/health")),
  };
  await smoke.run({
    env: { HOME: tempHome(t) },
    checks: [check],
    out: () => {},
  });
  assert.deepEqual(called, [
    "http://localhost:8080/",
    "https://localhost:8443/health",
  ]);
});

test("TC-70: a value that is not a port number is an error", (t) => {
  const HOME = tempHome(t);
  assert.throws(
    () => smoke.hostPorts({ HOME, HTTPS_PORT: "abc" }),
    /HTTPS_PORT is not a port number/,
  );
});

// A self-signed certificate for localhost, or null when openssl is not there.
function selfSigned(dir) {
  const key = path.join(dir, "k.pem");
  const cert = path.join(dir, "c.pem");
  const args = "req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=localhost";
  try {
    execFileSync(
      "openssl",
      [...args.split(" "), "-keyout", key, "-out", cert],
      { stdio: "ignore" },
    );
  } catch {
    return null;
  }
  return { key: fs.readFileSync(key), cert: fs.readFileSync(cert) };
}

// Close the servers after the test.
function closeAfter(t, ...servers) {
  t.after(() => {
    for (const server of servers) {
      server.closeAllConnections();
      server.close();
    }
  });
}

// A server that redirects each request to `location`.
function redirector(location, seen = []) {
  return http.createServer((req, res) => {
    seen.push(req.url);
    res.writeHead(308, { location });
    res.end();
  });
}

// Run the command itself, with only HOME and PATH. Gives { code, stdout }.
function command(HOME) {
  const child = spawn(process.execPath, [SMOKE], {
    env: { HOME, PATH: path.dirname(process.execPath) },
    timeout: 40000,
  });
  let stdout = "";
  child.stdout.on("data", (c) => (stdout += c));
  return new Promise((resolve) =>
    child.on("close", (code) => resolve({ code, stdout })),
  );
}

test("TC-71: the command calls the ports of the host file (F-01)", async (t) => {
  const pair = selfSigned(tempHome(t));
  if (!pair) return t.skip("openssl is not available");
  const app = https.createServer(pair, shop().listeners("request")[0]);
  const appPort = await listen(app);
  const redirect = redirector(`https://localhost:${appPort}/`);
  const redirectPort = await listen(redirect);
  closeAfter(t, app, redirect);
  const file = `HTTP_PORT=${redirectPort}\nHTTPS_PORT=${appPort}\n`;
  const { code, stdout } = await command(tempHome(t, file));
  assert.equal(stdout, NAMES.map((n) => `PASS ${n}\n`).join(""));
  assert.equal(code, 0);
});

const LOCATION_PORTS = [
  ["8443", ":8443", true],
  ["8443", "", false],
  ["8443", ":443", false],
  ["443", "", true],
  ["443", ":443", true],
  ["443", ":8443", false],
];

for (const [publicPort, suffix, pass] of LOCATION_PORTS) {
  const label = `public ${publicPort}, location port "${suffix}"`;
  test(`TC-72: ${label} ${pass ? "passes" : "fails"}`, async (t) => {
    const redirect = redirector(`https://localhost${suffix}/`);
    const port = await listen(redirect);
    closeAfter(t, redirect);
    const lines = [];
    const code = await smoke.run({
      env: { HOME: tempHome(t), HTTPS_PORT: publicPort },
      httpUrl: `http://127.0.0.1:${port}/`,
      checks: smoke.checks.filter((c) => c.name === "redirect"),
      out: (l) => lines.push(l),
    });
    assert.match(lines[0], pass ? /^PASS redirect$/ : /^FAIL redirect: /);
    assert.equal(code, pass ? 0 : 1);
  });
}

test("TC-73: SMOKE_BASE_URL replaces HTTPS, redirect uses HTTP_PORT", async (t) => {
  const app = shop();
  const appPort = await listen(app);
  const seen = [];
  const redirect = redirector(`https://127.0.0.1:${appPort}/`, seen);
  const redirectPort = await listen(redirect);
  closeAfter(t, app, redirect);
  const lines = [];
  const code = await smoke.run({
    env: {
      HOME: tempHome(t),
      SMOKE_BASE_URL: `http://127.0.0.1:${appPort}`,
      HTTP_PORT: String(redirectPort),
      HTTPS_PORT: "1",
    },
    out: (l) => lines.push(l),
  });
  assert.deepEqual(
    lines,
    NAMES.map((n) => `PASS ${n}`),
  );
  assert.deepEqual(seen, ["/"]);
  assert.equal(code, 0);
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
  assert.equal(lines.length, 7);
  assert.ok(lines.some((l) => /time limit/i.test(l)));
  assert.ok(lines.every((l) => l.startsWith("FAIL")));
  assert.equal(code, 1);
});

test("TC-19: the products check passes against the real createApp", async () => {
  const { createApp } = require("../../src/app");
  const { loadConfig } = require("../../src/config");
  const { createCatalogRepository } = require("../../src/catalog/repository");
  const { catalogDb } = require("../unit/catalog-db");
  const db = catalogDb([{ name: "Mug", priceMinor: 950, stock: 5 }]);
  const app = createApp({
    config: loadConfig({}),
    repository: createCatalogRepository(db),
    logger: { error() {} },
  });
  const server = http.createServer(app);
  const port = await listen(server);
  const lines = [];
  try {
    await smoke.run({
      baseUrl: `http://127.0.0.1:${port}`,
      httpUrl: `http://127.0.0.1:${port}/`,
      out: (l) => lines.push(l),
    });
  } finally {
    server.closeAllConnections();
    server.close();
  }
  assert.ok(
    lines.some((l) => l.startsWith("PASS products")),
    lines.join("\n"),
  );
});

// TC-39 (REQ-01, REQ-06): the order check asks for a random valid reference.
test("TC-39: the order page check passes and sends a valid reference", async () => {
  const seen = [];
  const app = http.createServer((req, res) => {
    if (req.url.startsWith("/orders/")) seen.push(req.url);
    res.writeHead(404, PRIVACY);
    res.end(ORDER_404[1]);
  });
  const port = await listen(app);
  const check = smoke.checks.find((c) => c.name === "order page");
  const base = `http://127.0.0.1:${port}`;
  try {
    for (let i = 0; i < 2; i += 1) {
      await check.fn({
        url: (p) => new URL(p, base).href,
        fetch: (u) => smoke.get(u),
      });
    }
  } finally {
    app.closeAllConnections();
    app.close();
  }
  assert.equal(seen.length, 2);
  for (const url of seen) assert.match(url, /^\/orders\/[A-Za-z0-9_-]{22}$/);
  assert.notEqual(seen[0], seen[1]);
});

const BAD_ORDER = [
  ["status 200", [200, "<h1>Order not found</h1>", PRIVACY]],
  ["status 500", [500, "Order not found", PRIVACY]],
  ["other body", [404, "<h1>Nope</h1>", PRIVACY]],
  [
    "no cache header",
    [404, "Order not found", { ...PRIVACY, "cache-control": "" }],
  ],
  [
    "no robots header",
    [404, "Order not found", { ...PRIVACY, "x-robots-tag": "all" }],
  ],
  [
    "no referrer header",
    [404, "Order not found", { ...PRIVACY, "referrer-policy": "origin" }],
  ],
];

for (const [label, answer] of BAD_ORDER) {
  test(`TC-39: order page ${label} fails only order page`, async () => {
    const { lines, code } = await runWith({ order: answer });
    const failed = lines.filter((l) => l.startsWith("FAIL"));
    assert.equal(failed.length, 1);
    assert.match(failed[0], /^FAIL order page: /);
    assert.equal(code, 1);
  });
}
