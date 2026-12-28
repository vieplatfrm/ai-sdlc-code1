// PBI 57 TC-46 REQ-05, TC-43 REQ-07 (TH-03, TH-09): the order page.
// TC-46: 50 requests/s with 10,000 products and 1,000 orders, p95 500 ms or less.
// TC-43: 1,000 random valid references give the same 404 bytes.
// LOAD_SECONDS sets the run time (default 10).
const test = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const crypto = require("node:crypto");
const { setTimeout: sleep } = require("node:timers/promises");
const { createApp } = require("../../src/app");
const { loadConfig } = require("../../src/config");
const { openDatabase } = require("../../src/db/open");
const { createCatalogRepository } = require("../../src/catalog/repository");

const RATE = 50;
const PRODUCTS = 10000;
const ORDERS = 1000;
const GUESSES = 1000;
const P95_MS = 500;
const SECONDS = Number(process.env.LOAD_SECONDS) || 10;

// A made-up reference: 22 base64url characters from a seeded counter.
const reference = (n) =>
  crypto
    .createHash("sha256")
    .update(`ref-${n}`)
    .digest("base64url")
    .slice(0, 22);

function seed(db) {
  const product = db.prepare(
    "INSERT INTO products (name, price_minor, currency, stock) VALUES (?, ?, 'EUR', ?)",
  );
  const order = db.prepare(
    `INSERT INTO orders (id, reference, checkout_token, created_at, total_minor,
       currency, full_name, street, city, postal_code, country)
     VALUES (?, ?, ?, 1, 200, 'EUR', 'Ann Lee', '1 Made-up Road', 'Nowhere', '0', 'Utopia')`,
  );
  const line = db.prepare(
    "INSERT INTO order_lines (order_id, product_id, name, unit_minor, quantity) VALUES (?, ?, ?, 100, 2)",
  );
  db.transaction(() => {
    for (let i = 1; i <= PRODUCTS; i += 1)
      product.run(`Product ${i}`, 100 + i, 1e6);
    for (let i = 1; i <= ORDERS; i += 1) {
      order.run(i, reference(i), String(i).padStart(22, "A"));
      line.run(i, i, `Product ${i}`);
    }
  })();
}

const agent = new http.Agent({ keepAlive: true });

// Gives { status, ms, body }. A transport error rejects.
function get(port, path) {
  const started = performance.now();
  return new Promise((resolve, reject) => {
    const req = http.request(
      { port, host: "127.0.0.1", path, agent, timeout: 10000 },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            ms: performance.now() - started,
            body: Buffer.concat(chunks),
          }),
        );
      },
    );
    req.on("error", reject);
    req.on("timeout", () => req.destroy(new Error("no answer in 10 s")));
    req.end();
  });
}

const percentile = (sorted, p) =>
  sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * p) - 1)];

async function withApp(run) {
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
  try {
    await run(server.address().port);
  } finally {
    agent.destroy();
    server.closeAllConnections();
    server.close();
  }
}

test("TC-46 REQ-05: p95 is 500 ms or less at 50 requests/s", async () => {
  await withApp(async (port) => {
    const total = RATE * SECONDS;
    const pending = [];
    const begin = performance.now();
    for (let n = 0; n < total; n += 1) {
      pending.push(get(port, `/orders/${reference((n % ORDERS) + 1)}`));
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
  });
});

test("TC-43 REQ-07: 1,000 random references give the same 404 bytes", async () => {
  await withApp(async (port) => {
    const first = await get(port, `/orders/${reference(100000)}`);
    assert.equal(first.status, 404);
    for (let n = 0; n < GUESSES; n += 1) {
      const answer = await get(port, `/orders/${reference(100001 + n)}`);
      assert.equal(answer.status, 404);
      assert.ok(answer.body.equals(first.body), `body differs at ${n}`);
    }
  });
});
