// PBI 62 T-02: the seed flag --if-empty for the deploy command (REQ-06).
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { openDatabase } = require("../../src/db/open");
const { seed } = require("../../src/db/seed");

const SEED = path.join(__dirname, "..", "..", "src", "db", "seed.js");
const ROWS =
  "SELECT id, name, description, price_minor, currency, stock FROM products ORDER BY id";

function tempDb(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shoplite-seed-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return path.join(dir, "catalog.db");
}

function runSeed(file, ...args) {
  return spawnSync(process.execPath, [SEED, ...args], {
    env: { ...process.env, DB_PATH: file },
    encoding: "utf8",
  });
}

function hash(file) {
  return crypto
    .createHash("sha256")
    .update(fs.readFileSync(file))
    .digest("hex");
}

function readRows(file) {
  const db = openDatabase(file);
  try {
    return db.prepare(ROWS).all();
  } finally {
    db.close();
  }
}

test("TC-12 REQ-06: seed --if-empty keeps a catalog with 3 products", (t) => {
  const file = tempDb(t);
  const db = openDatabase(file);
  seed(db, { count: 3, categories: 1 });
  db.prepare("UPDATE products SET stock = 42 WHERE id = 1").run();
  db.close();
  const before = readRows(file);
  const fileHash = hash(file);

  const run = runSeed(file, "--if-empty");

  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /catalog has data/);
  assert.equal(hash(file), fileHash, "the seed wrote nothing to the file");
  assert.deepEqual(readRows(file), before);
  assert.equal(before.length, 3);
});

test("TC-13 REQ-06: seed --if-empty fills an empty catalog", (t) => {
  const file = tempDb(t);

  const run = runSeed(file, "--if-empty");

  assert.equal(run.status, 0, run.stderr);
  assert.equal(readRows(file).length, 45);
});

test("REQ-06: seed with ifEmpty returns false and makes 0 changes", () => {
  const db = openDatabase(":memory:");
  assert.equal(seed(db, { count: 3, ifEmpty: true }), true);
  const changes = db.prepare("SELECT total_changes()").pluck().get();
  assert.equal(seed(db, { count: 5, ifEmpty: true }), false);
  assert.equal(db.prepare("SELECT total_changes()").pluck().get(), changes);
  assert.equal(db.prepare("SELECT COUNT(*) FROM products").pluck().get(), 3);
});

test("REQ-06: --if-empty with --reset fails and writes nothing", (t) => {
  const file = tempDb(t);
  const db = openDatabase(file);
  seed(db, { count: 3 });
  db.close();
  const fileHash = hash(file);

  const run = runSeed(file, "--if-empty", "--reset");

  assert.equal(run.status, 1);
  assert.match(run.stderr, /--if-empty and --reset/);
  assert.equal(hash(file), fileHash);
});
