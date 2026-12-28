// TC-57..TC-59 and PBI 62 TC-69: Caddy and the real app process.
// Needs Linux with rootless Podman: the proxy container uses the host network.
// The tests are skipped with a message when Podman is not there.
// Each test uses its own loopback address, so each has its own rate limit.
const nodeTest = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { execFileSync, spawn, spawnSync } = require("node:child_process");
const { once } = require("node:events");
const { setTimeout: sleep } = require("node:timers/promises");
const { openDatabase } = require("../../src/db/open");
const { addProduct } = require("../unit/catalog-db");

const SRC = path.join(__dirname, "..", "..", "src");
const IMAGE = "shoplite-caddy:test";
const NAME = `shoplite-proxy-test-${process.pid}`;
// A second proxy: its public HTTPS port differs from https_port (TC-69).
const MOVED = `${NAME}-moved`;
const LIMIT = 5;
const ROOT_CERT = "/data/caddy/pki/authorities/local/root.crt";

// Only a missing program is a skip. A Podman that is there and fails is a failure.
const skip =
  spawnSync("podman", ["--version"]).error?.code === "ENOENT" &&
  "Podman is not there.";
const test = (name, fn) => nodeTest.test(name, { skip }, fn);
const before = (fn, options) => skip || nodeTest.before(fn, options);
const after = (fn) => skip || nodeTest.after(fn);

let dir;
let app;
let httpPort;
let httpsPort;
let ca;

const podman = (...args) =>
  execFileSync("podman", args, { encoding: "utf8", stdio: "pipe" });

async function freePort() {
  const server = net.createServer().listen(0);
  await once(server, "listening");
  const { port } = server.address();
  server.close();
  return port;
}

function send(client, options) {
  return new Promise((resolve, reject) => {
    const request = client.request(
      { host: "127.0.0.1", agent: false, timeout: 5000, ...options },
      (res) => {
        res.resume();
        res.on("end", () => resolve(res));
      },
    );
    request.on("timeout", () => request.destroy(new Error("timeout")));
    request.on("error", reject);
    request.end(options.body);
  });
}

const get = (from, url = "/api/products", headers = {}) =>
  send(https, {
    port: httpsPort,
    path: url,
    localAddress: from,
    servername: "localhost",
    ca,
    headers: { host: `localhost:${httpsPort}`, ...headers },
  });

// The app listens on a Unix socket in this folder, as in compose.yaml (ADR-05).
const socketDir = () => path.join(dir, "run");

async function startApp() {
  fs.mkdirSync(socketDir());
  const file = path.join(dir, "catalog.db");
  const db = openDatabase(file);
  addProduct(db, { name: "Blue mug" });
  db.close();
  app = spawn(process.execPath, [path.join(SRC, "server.js")], {
    env: {
      ...process.env,
      APP_SOCKET: path.join(socketDir(), "app.sock"),
      DB_PATH: file,
      HTTP_MAX_AGE_S: "60",
    },
  });
  await once(app.stdout, "data", {
    signal: AbortSignal.timeout(10000),
  });
}

async function stopApp() {
  if (!app || app.exitCode !== null || app.signalCode !== null) return;
  app.kill();
  await once(app, "exit");
}

// Start a proxy on the host network with these port settings.
function runProxy(name, ports) {
  const settings = {
    ...ports,
    RATE_LIMIT_EVENTS: LIMIT,
  };
  podman(
    "run",
    "--detach",
    "--name",
    name,
    "--network",
    "host",
    "--volume",
    `${socketDir()}:/run/shoplite`,
    ...Object.entries(settings).flatMap(([k, v]) => ["--env", `${k}=${v}`]),
    IMAGE,
  );
}

// The proxy makes its certificate at start. Try until a request works.
async function waitFor(request) {
  const end = Date.now() + 30000;
  for (;;) {
    try {
      return await request();
    } catch (err) {
      if (Date.now() > end) throw err;
      await sleep(500);
    }
  }
}

before(
  async () => {
    podman("build", "--tag", IMAGE, path.join(SRC, "proxy"));
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "shoplite-proxy-"));
    await startApp();
    httpPort = await freePort();
    httpsPort = await freePort();
    runProxy(NAME, {
      HTTP_PORT: httpPort,
      HTTPS_PORT: httpsPort,
      PUBLIC_HTTPS_PORT: httpsPort,
    });
    await waitFor(() => {
      ca = podman("exec", NAME, "cat", ROOT_CERT);
      return get("127.0.0.10", "/health");
    });
  },
  { timeout: 600000 },
);

after(async () => {
  try {
    podman("rm", "--force", "--ignore", "--volumes", NAME, MOVED);
  } finally {
    await stopApp();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("TC-58: HTTP redirects to HTTPS (TH-05)", async () => {
  const res = await send(http, {
    port: httpPort,
    path: "/api/products?page=1",
    headers: { host: `localhost:${httpPort}` },
  });
  assert.ok([301, 308].includes(res.statusCode), String(res.statusCode));
  // Caddy can omit the port: https_port stands for the public port 443.
  assert.match(
    res.headers.location,
    /^https:\/\/localhost(:\d+)?\/api\/products\?page=1$/,
  );
});

test("TC-58: HTTPS answers have the HSTS header (TH-06)", async () => {
  const res = await get("127.0.0.2");
  assert.equal(res.statusCode, 200);
  assert.equal(res.headers["strict-transport-security"], "max-age=31536000");
});

test("PBI 62 TC-69 REQ-08: the redirect names the public HTTPS port", async () => {
  const ports = {
    HTTP_PORT: await freePort(),
    HTTPS_PORT: await freePort(),
    PUBLIC_HTTPS_PORT: await freePort(),
  };
  const port = ports.PUBLIC_HTTPS_PORT;
  runProxy(MOVED, ports);

  const answer = await waitFor(() =>
    send(https, {
      port,
      path: "/health",
      servername: "localhost",
      ca: podman("exec", MOVED, "cat", ROOT_CERT),
      headers: { host: `localhost:${port}` },
    }),
  );
  assert.equal(answer.statusCode, 200);

  // A client names the published HTTP port, which Caddy does not know.
  const redirect = await send(http, {
    port: ports.HTTP_PORT,
    path: "/",
    headers: { host: "localhost:8080" },
  });
  assert.ok([301, 308].includes(redirect.statusCode));
  assert.equal(redirect.headers.location, `https://localhost:${port}/`);
});

test("TC-59: 1 client above the limit gets 429, others get 200 (TH-04)", async () => {
  for (let i = 0; i < LIMIT; i += 1) {
    assert.equal((await get("127.0.0.3")).statusCode, 200);
  }
  const limited = await get("127.0.0.3");
  assert.equal(limited.statusCode, 429);
  assert.equal(
    limited.headers["strict-transport-security"],
    "max-age=31536000",
  );
  // A header from the client does not change the key of the limit.
  const spoofed = await get("127.0.0.3", "/api/products", {
    "x-forwarded-for": "203.0.113.7",
  });
  assert.equal(spoofed.statusCode, 429);
  assert.equal((await get("127.0.0.4")).statusCode, 200);
});

const post = (from, url) => {
  const body = JSON.stringify({
    cart: { v: 1, changed: Math.floor(Date.now() / 1000), lines: [] },
    productId: "1",
  });
  return send(https, {
    method: "POST",
    port: httpsPort,
    path: url,
    localAddress: from,
    servername: "localhost",
    ca,
    body,
    headers: {
      host: `localhost:${httpsPort}`,
      "content-type": "application/json",
      "content-length": Buffer.byteLength(body),
    },
  });
};

test("PBI 2 TC-71 REQ-01: the limit covers the cart changes (TH-05)", async () => {
  const urls = ["/cart/lines", "/cart/lines/1", "/cart/lines/1/delete"];
  for (let i = 0; i < LIMIT; i += 1) {
    const res = await post("127.0.0.6", urls[i % urls.length]);
    assert.notEqual(res.statusCode, 429);
  }
  for (const url of urls) {
    assert.equal((await post("127.0.0.6", url)).statusCode, 429, url);
  }
  const other = await post("127.0.0.7", "/cart/lines/1/delete");
  assert.equal(other.statusCode, 200);
});

test("PBI 55 TC-56 REQ-10: the limit covers /checkout (TH-08)", async () => {
  const body = JSON.stringify({ cart: [] });
  const call = (from, method, url) =>
    send(https, {
      method,
      port: httpsPort,
      path: url,
      localAddress: from,
      servername: "localhost",
      ca,
      body: method === "POST" ? body : undefined,
      headers: {
        host: `localhost:${httpsPort}`,
        ...(method === "POST" && {
          "content-type": "application/json",
          "content-length": Buffer.byteLength(body),
        }),
      },
    });
  const routes = [
    ["GET", "/checkout"],
    ["POST", "/checkout/view"],
    ["POST", "/checkout/orders"],
  ];
  for (let i = 0; i < LIMIT; i += 1) {
    const [method, url] = routes[i % routes.length];
    assert.notEqual((await call("127.0.0.8", method, url)).statusCode, 429);
  }
  for (const [method, url] of routes) {
    assert.equal((await call("127.0.0.8", method, url)).statusCode, 429, url);
  }
  // Another client address has its own limit.
  assert.equal((await call("127.0.0.9", "GET", "/checkout")).statusCode, 200);
});

test("PBI 57 TC-43 REQ-07: the limit covers /orders (TH-03, TH-09)", async () => {
  const reference = "AbCdEfGhIjKlMnOpQrStUv";
  const url = `/orders/${reference}`;
  for (let i = 0; i < LIMIT; i += 1) {
    const res = await get("127.0.0.11", i % 2 ? url : "/orders/abc");
    assert.equal(res.statusCode, 404);
    assert.equal(res.headers["cache-control"], "no-store");
  }
  assert.equal((await get("127.0.0.11", url)).statusCode, 429);
  // Another client address has its own limit.
  assert.equal((await get("127.0.0.12", url)).statusCode, 404);
});

// This test stops the app. Keep it last.
test("TC-57 REQ-17: Cache-Control passes and the proxy keeps no copy", async () => {
  const first = await get("127.0.0.5");
  assert.equal(first.statusCode, 200);
  assert.equal(first.headers["cache-control"], "public, max-age=60");
  await stopApp();
  const second = await get("127.0.0.5");
  assert.equal(second.statusCode, 502);
});
