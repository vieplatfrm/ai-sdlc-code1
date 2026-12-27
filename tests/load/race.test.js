// TC-51 REQ-10 (TH-04): 100 competing placements on 10 connections.
// Each worker is one connection to one SQLite file. 0 products go below 0.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Worker } = require("node:worker_threads");
const { openDatabase } = require("../../src/db/open");

const WORKERS = 10;
const PER_WORKER = 10;
const PRODUCTS = 3;
const STOCK = 40; // 100 orders of 1 to 2 items ask for about 150 of 120

function run(file, jobs) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(path.join(__dirname, "race-worker.js"), {
      workerData: { file, jobs },
    });
    worker.once("message", resolve);
    worker.once("error", reject);
  });
}

test("TC-51 REQ-10: 100 competing placements keep stock at 0 or more", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "race-"));
  const file = path.join(dir, "shop.db");
  try {
    const db = openDatabase(file);
    for (let id = 1; id <= PRODUCTS; id += 1) {
      db.prepare(
        "INSERT INTO products (id, name, price_minor, currency, stock) VALUES (?, ?, 100, 'EUR', ?)",
      ).run(id, `Product ${id}`, STOCK);
    }
    const batches = [];
    for (let w = 0; w < WORKERS; w += 1) {
      const jobs = [];
      for (let j = 0; j < PER_WORKER; j += 1) {
        const n = w * PER_WORKER + j;
        jobs.push({
          lines: [{ productId: (n % PRODUCTS) + 1, quantity: (n % 2) + 1 }],
          token: String(n).padStart(22, "A"),
        });
      }
      batches.push(jobs);
    }

    const answers = (
      await Promise.all(batches.map((jobs) => run(file, jobs)))
    ).flat();
    assert.equal(answers.length, 100);
    assert.deepEqual([...new Set(answers)].sort(), ["placed", "stock"]);

    const below = db
      .prepare("SELECT count(*) FROM products WHERE stock < 0")
      .pluck()
      .get();
    assert.equal(below, 0);
    // Sold items equal the stock that left. No item sold twice.
    const left = db.prepare("SELECT sum(stock) FROM products").pluck().get();
    const sold = db
      .prepare("SELECT coalesce(sum(quantity), 0) FROM order_lines")
      .pluck()
      .get();
    assert.equal(left + sold, STOCK * PRODUCTS);
    const orders = db.prepare("SELECT count(*) FROM orders").pluck().get();
    assert.equal(orders, answers.filter((a) => a === "placed").length);
    assert.ok(orders > 0 && orders < 100, `${orders} orders`);
    db.close();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
