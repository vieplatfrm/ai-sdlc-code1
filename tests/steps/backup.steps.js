// Steps for the daily backup job (PBI #62, REQ-18, REQ-19).
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Database = require("better-sqlite3");
const { Given, When, Then, After } = require("@cucumber/cucumber");
const { runBackup, copyName } = require("../../src/deploy/backup");
const { makeCatalog, backupFiles } = require("../unit/backup-db");

const NOW = new Date("2026-12-08T10:00:00Z");

function backupWorld(world) {
  if (!world.backup) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "shoplite-backup-"));
    const dir = path.join(root, "backups");
    fs.mkdirSync(dir);
    world.backup = { root, dir, dbPath: path.join(root, "catalog.db") };
  }
  return world.backup;
}

function count(file, table) {
  const db = new Database(file, { readonly: true });
  try {
    return db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
  } finally {
    db.close();
  }
}

After(function () {
  if (this.backup)
    fs.rmSync(this.backup.root, { recursive: true, force: true });
});

Given(
  "the database holds {int} products and {int} orders",
  function (products, orders) {
    const { dbPath } = backupWorld(this);
    makeCatalog(dbPath, { products, orders });
  },
);

Given("{int} backup copies exist", function (copies) {
  const { dbPath, dir } = backupWorld(this);
  makeCatalog(dbPath);
  this.backup.old = [];
  for (let i = 0; i < copies; i += 1) {
    const name = copyName(new Date(Date.UTC(2026, 11, 1 + i)));
    fs.writeFileSync(path.join(dir, name), "");
    this.backup.old.push(name);
  }
});

When(/^the daily backup (?:runs|writes the \d+th copy)$/, async function () {
  const { dbPath, dir } = backupWorld(this);
  this.backup.before = backupFiles(dir);
  this.backup.copy = await runBackup({ dbPath, dir, keep: 7, now: NOW });
});

Then(
  "{int} new copy exists and it holds {int} products and {int} orders",
  function (copies, products, orders) {
    const { dir, before, copy } = this.backup;
    const added = backupFiles(dir).filter((name) => !before.includes(name));
    assert.equal(added.length, copies);
    assert.equal(path.join(dir, added[0]), copy);
    assert.equal(count(copy, "products"), products);
    assert.equal(count(copy, "orders"), orders);
  },
);

Then("{int} copies remain and the oldest copy is gone", function (copies) {
  const { dir, old } = this.backup;
  const files = backupFiles(dir);
  assert.equal(files.length, copies);
  assert.ok(!files.includes(old[0]), `${old[0]} is gone`);
  assert.ok(files.includes(copyName(NOW)));
});
