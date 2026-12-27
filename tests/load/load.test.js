// TC-56 REQ-10 (TH-08): 50 requests/s with 10,000 products, p95 500 ms or less.
// The mix: GET /checkout, POST /checkout/view and POST /checkout/orders.
// LOAD_SECONDS sets the run time (default 10).
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { setTimeout: sleep } = require("node:timers/promises");
const { createApp } = require("../../src/app");
const { loadConfig } = require("../../src/config");
const { openDatabase } = require("../../src/db/open");
const { createCatalogRepository } = require("../../src/catalog/repository");

const RATE = 50;
const PRODUCTS = 10000;
const P95_MS = 500;
const SECONDS = Number(process.env.LOAD_SECONDS) || 10;
const DELIVERY = {
  fullName: "Ann Lee",
  street: "1 Made-up Road",
  city: "Nowhere",
  postalCode: "00000",
  country: "Utopia",
};

function seed(db) {
  const add = db.prepare(
    "INSERT INTO products (name, price_minor, currency, stock) VALUES (?, ?, 'EUR', ?)",
  );
  db.transaction(() => {
    for (let i = 1; i <= PRODUCTS; i += 1)
      add.run(`Product ${i}`, 100 + i, 1e6);
  })();
}

const agent = new http.Agent({ keepAlive: true });

// Gives { status, ms }. A transport error rejects.
function call(port, method, path, body) {
  const started = performance.now();
  return new Promise((resolve, reject) => {
    const text = body && JSON.stringify(body);
    const req = http.request(
      {
        port,
        host: "127.0.0.1",
        method,
        path,
        agent,
        timeout: 10000,
        headers: text
          ? {
              "content-type": "application/json",
              "content-length": Buffer.byteLength(text),
            }
          : {},
      },
      (res) => {
        res.resume();
        res.on("end", () =>
          resolve({ status: res.statusCode, ms: performance.now() - started }),
        );
      },
    );
    req.on("error", reject);
    req.on("timeout", () => req.destroy(new Error("no answer in 10 s")));
    req.end(text);
  });
}

function request(port, n) {
  const id = (n * 7919) % PRODUCTS || 1;
  const cart = [{ productId: id, quantity: 1 }];
  if (n % 3 === 0) return call(port, "GET", "/checkout");
  if (n % 3 === 1) return call(port, "POST", "/checkout/view", { cart });
  return call(port, "POST", "/checkout/orders", {
    cart,
    delivery: DELIVERY,
    token: String(n).padStart(22, "A"),
  });
}

const percentile = (sorted, p) =>
  sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)];

test("TC-56 REQ-10: p95 is 500 ms or less at 50 requests/s", async () => {
  const db = openDatabase(":memory:");
  seed(db);
  const app = createApp({
    config: loadConfig({}),
    repository: createCatalogRepository(db),
    db,
    logger: { error() {} },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const { port } = server.address();
  try {
    const total = RATE * SECONDS;
    const pending = [];
    const begin = performance.now();
    for (let n = 0; n < total; n += 1) {
      pending.push(request(port, n));
      const next = begin + ((n + 1) * 1000) / RATE;
      await sleep(Math.max(0, next - performance.now()));
    }
    const answers = await Promise.all(pending);
    const bad = answers.filter((a) => a.status !== 200);
    assert.equal(bad.length, 0, `statuses: ${bad.map((a) => a.status)}`);
    const times = answers.map((a) => a.ms).sort((a, b) => a - b);
    const p95 = percentile(times, 0.95);
    console.log(`load: ${total} requests, p95 ${p95.toFixed(1)} ms`);
    assert.ok(p95 <= P95_MS, `p95 ${p95.toFixed(1)} ms is above ${P95_MS} ms`);
  } finally {
    agent.destroy();
    server.closeAllConnections();
    server.close();
  }
});
