// PBI 62 T-04: the daily backup job (REQ-18, REQ-19, TH-19).
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");
const {
  runBackup,
  createBackupJob,
  copyName,
  HOUR_MS,
} = require("../../src/deploy/backup");
const {
  ORDER_MARKER,
  tempDir,
  makeCatalog,
  backupFiles,
} = require("./backup-db");

const NOW = new Date("2026-12-08T10:00:00Z");

function rows(file, sql) {
  const db = new Database(file, { readonly: true });
  try {
    return db.prepare(sql).all();
  } finally {
    db.close();
  }
}

function tableNames(file) {
  return rows(
    file,
    "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
  ).map((row) => row.name);
}

function hash(file) {
  return crypto
    .createHash("sha256")
    .update(fs.readFileSync(file))
    .digest("hex");
}

function setup(t, options) {
  const root = tempDir(t);
  const dbPath = makeCatalog(path.join(root, "catalog.db"), options);
  const dir = path.join(root, "backups");
  fs.mkdirSync(dir);
  return { root, dbPath, dir };
}

test("copyName uses the UTC day", () => {
  assert.equal(
    copyName(new Date("2026-12-08T23:59:59Z")),
    "shoplite-2026-12-08.db",
  );
  assert.equal(
    copyName(new Date("2026-12-09T00:00:00Z")),
    "shoplite-2026-12-09.db",
  );
});

test("TC-34 REQ-18: the copy has all products and 0 orders", async (t) => {
  const { dbPath, dir } = setup(t, { products: 5, orders: 2 });

  const copy = await runBackup({ dbPath, dir, keep: 7, now: NOW });

  assert.equal(copy, path.join(dir, "shoplite-2026-12-08.db"));
  assert.deepEqual(fs.readdirSync(dir), ["shoplite-2026-12-08.db"]);
  assert.deepEqual(tableNames(copy), tableNames(dbPath));
  assert.equal(rows(copy, "SELECT * FROM orders").length, 0);
  assert.equal(rows(dbPath, "SELECT * FROM orders").length, 2);
  for (const table of ["products", "categories", "product_categories"]) {
    const sql = `SELECT * FROM ${table} ORDER BY 1, 2`;
    assert.deepEqual(rows(copy, sql), rows(dbPath, sql), table);
  }
  assert.equal(rows(copy, "SELECT * FROM products").length, 5);
});

test("TC-35 REQ-18: a database with no orders table is copied", async (t) => {
  const { dbPath, dir } = setup(t, { products: 3, orders: null });
  // A file from before PBI 55 has no order tables.
  const old = new Database(dbPath);
  old.exec("DROP TABLE payments; DROP TABLE order_lines; DROP TABLE orders");
  old.close();

  const copy = await runBackup({ dbPath, dir, keep: 7, now: NOW });

  assert.deepEqual(tableNames(copy), tableNames(dbPath));
  assert.ok(!tableNames(copy).includes("orders"));
  assert.equal(rows(copy, "SELECT * FROM products").length, 3);
});

test("TC-36 REQ-18: no order data stays in the copy bytes (TH-19)", async (t) => {
  const { dbPath, dir } = setup(t, { products: 5, orders: 50 });
  assert.ok(fs.readFileSync(dbPath).includes(ORDER_MARKER), "precondition");

  const copy = await runBackup({ dbPath, dir, keep: 7, now: NOW });

  assert.equal(fs.readFileSync(copy).includes(ORDER_MARKER), false);
  assert.deepEqual(fs.readdirSync(dir), [path.basename(copy)]);
  const db = new Database(copy, { readonly: true });
  try {
    assert.equal(db.pragma("freelist_count", { simple: true }), 0);
    assert.equal(db.pragma("journal_mode", { simple: true }), "delete");
  } finally {
    db.close();
  }
});

test("TC-37 REQ-18: 1 copy for each UTC day", async (t) => {
  const { dbPath, dir } = setup(t);
  const counts = [];
  for (const at of [
    "2026-12-08T23:59:59Z",
    "2026-12-08T23:59:59Z",
    "2026-12-09T00:00:00Z",
  ]) {
    await runBackup({ dbPath, dir, keep: 7, now: new Date(at) });
    counts.push(backupFiles(dir).length);
  }
  assert.deepEqual(counts, [1, 1, 2]);
});

test("TC-38 REQ-18: a failed copy leaves no file, logs no data and retries", async (t) => {
  const { root, dbPath } = setup(t, { products: 5, orders: 2 });
  // A file in the place of the folder makes each write fail.
  const dir = path.join(root, "not-a-folder");
  fs.writeFileSync(dir, "");
  const sourceHash = hash(dbPath);
  const lines = [];
  const timers = [];
  const job = createBackupJob({
    dbPath,
    dir,
    keep: 7,
    clock: () => NOW,
    log: (line) => lines.push(line),
    schedule: (fn, ms) => timers.push({ fn, ms }),
  });

  await job.start();

  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, HOUR_MS);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^backup failed: /);
  assert.ok(!lines[0].includes(ORDER_MARKER));
  assert.ok(!lines[0].includes("Product"));
  assert.equal(hash(dbPath), sourceHash);

  // The next hour: the folder is there now.
  fs.rmSync(dir);
  fs.mkdirSync(dir);
  await timers[0].fn();

  assert.deepEqual(backupFiles(dir), ["shoplite-2026-12-08.db"]);
  assert.deepEqual(fs.readdirSync(dir), ["shoplite-2026-12-08.db"]);
  assert.match(lines[1], /^backup ok: shoplite-2026-12-08\.db$/);
  assert.equal(hash(dbPath), sourceHash);
});

test("TC-38 REQ-18: a copy that fails after the write leaves no file", async (t) => {
  const { dbPath, dir } = setup(t, { products: 5, orders: 2 });
  const sourceHash = hash(dbPath);

  await assert.rejects(
    runBackup({
      dbPath,
      dir,
      keep: 7,
      now: NOW,
      afterCopy: () => {
        throw new Error("disk full");
      },
    }),
    /disk full/,
  );

  assert.deepEqual(fs.readdirSync(dir), []);
  assert.equal(hash(dbPath), sourceHash);
});

for (const [existing, expected] of [
  [0, 1],
  [6, 7],
  [7, 7],
  [10, 7],
]) {
  test(`TC-39 REQ-19: ${existing} copies, then 1 new copy, gives ${expected}`, async (t) => {
    const { dbPath, dir } = setup(t);
    const old = [];
    for (let i = 0; i < existing; i += 1) {
      const day = new Date(Date.UTC(2026, 10, 20 + i));
      old.push(copyName(day));
      fs.writeFileSync(path.join(dir, copyName(day)), "");
    }
    fs.writeFileSync(path.join(dir, "notes.txt"), "keep me");
    fs.writeFileSync(path.join(dir, "shoplite-latest.db"), "keep me");

    await runBackup({ dbPath, dir, keep: 7, now: NOW });

    const files = backupFiles(dir);
    const kept = [...old, copyName(NOW)].slice(-expected);
    assert.deepEqual(files, kept);
    assert.ok(fs.existsSync(path.join(dir, "notes.txt")));
    assert.ok(fs.existsSync(path.join(dir, "shoplite-latest.db")));
  });
}

test("TC-39 REQ-19: BACKUP_KEEP 1 keeps only the new copy", async (t) => {
  const { dbPath, dir } = setup(t);
  fs.writeFileSync(path.join(dir, "shoplite-2026-12-01.db"), "");

  await runBackup({ dbPath, dir, keep: 1, now: NOW });

  assert.deepEqual(backupFiles(dir), ["shoplite-2026-12-08.db"]);
});
