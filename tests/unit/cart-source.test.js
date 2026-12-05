// The product source of the cart, with its timeout (ADR-04, TH-06).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { performance } = require("node:perf_hooks");
const { setImmediate: nextTurn } = require("node:timers/promises");
const Database = require("better-sqlite3");
const {
  createProductSource,
  createSqliteLookup,
  SourceTimeoutError,
} = require("../../src/cart/source");
const { openDatabase } = require("../../src/db/open");
const { addProduct } = require("./catalog-db");

const MUG = { id: 1, name: "Mug", price_minor: 950, currency: "EUR", stock: 5 };

// A source that answers after delayMs of the fake clock.
function slowSource(delayMs) {
  const findStock = () =>
    new Promise((resolve) => setTimeout(() => resolve([MUG]), delayMs));
  return createProductSource({ findStock, timeoutMs: 3000 });
}

function mugFile(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shoplite-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "catalog.db");
  const db = openDatabase(file);
  addProduct(db, { name: "Mug", priceMinor: 950, stock: 5 });
  db.close();
  return file;
}

const fileSource = (file, timeoutMs) =>
  createProductSource({
    findStock: createSqliteLookup(file, { timeoutMs }),
    timeoutMs,
  });

test("TC-28 REQ-19: an answer at 2999 ms passes", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const answer = slowSource(2999).findMany([1]);
  await nextTurn();
  t.mock.timers.tick(2999);
  assert.deepEqual(await answer, [MUG]);
});

test("TC-28 REQ-19 REQ-20: no answer at 3000 ms fails", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const answer = slowSource(3001).findMany([1]);
  const rejected = assert.rejects(answer, SourceTimeoutError);
  await nextTurn();
  t.mock.timers.tick(3000);
  await rejected;
});

test("TC-29 REQ-19 REQ-20: a database error rejects", async () => {
  const failure = new Error("SQLITE_ERROR");
  const source = createProductSource({
    findStock: () => {
      throw failure;
    },
    timeoutMs: 3000,
  });
  await assert.rejects(source.findMany([1]), failure);
});

test("REQ-13: each call reads the current price and stock", async (t) => {
  const file = mugFile(t);
  const source = fileSource(file, 3000);
  assert.deepEqual(await source.findMany([1, 99]), [MUG]);
  const writer = new Database(file);
  writer.prepare("UPDATE products SET price_minor = 1000, stock = 0").run();
  writer.close();
  assert.deepEqual(await source.findMany([1]), [
    { ...MUG, price_minor: 1000, stock: 0 },
  ]);
});

test("TC-30 REQ-19: a locked database file fails in less than 1 s", async (t) => {
  const file = mugFile(t);
  const source = fileSource(file, 100);
  const locker = new Database(file);
  t.after(() => locker.close());
  // In WAL mode, only the exclusive locking mode stops a reader.
  locker.pragma("locking_mode = EXCLUSIVE");
  locker.prepare("UPDATE products SET stock = 4").run();

  const start = performance.now();
  await assert.rejects(source.findMany([1]), { code: /^SQLITE_BUSY/ });
  assert.ok(performance.now() - start < 1000);

  // The source works again when the lock goes away.
  locker.close();
  assert.equal((await source.findMany([1]))[0].stock, 4);
});

test("REQ-19: a missing database file rejects and is not made", async (t) => {
  const file = path.join(path.dirname(mugFile(t)), "none.db");
  await assert.rejects(fileSource(file, 100).findMany([1]));
  assert.equal(fs.existsSync(file), false);
});
