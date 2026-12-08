// PBI 62 T-04: backup settings, checked at start (REQ-19).
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { loadConfig, ConfigError } = require("../../src/config");
const { tempDir, makeCatalog } = require("./backup-db");

const BACKUP = path.join(__dirname, "..", "..", "src", "deploy", "backup.js");

test("TC-40 REQ-19: BACKUP_KEEP is 7 when unset and takes 1 to 365", () => {
  assert.equal(loadConfig({}).backupKeep, 7);
  for (const value of [1, 7, 365]) {
    assert.equal(loadConfig({ BACKUP_KEEP: String(value) }).backupKeep, value);
  }
});

test("TC-40 REQ-19: a bad BACKUP_KEEP stops the configuration", () => {
  for (const value of ["0", "366", "-1", "abc", "", "1.5"]) {
    assert.throws(
      () => loadConfig({ BACKUP_KEEP: value }),
      (err) =>
        err instanceof ConfigError && err.message.includes("BACKUP_KEEP"),
      `value "${value}"`,
    );
  }
});

test("BACKUP_DIR is backups when unset and must not be empty", () => {
  assert.equal(loadConfig({}).backupDir, "backups");
  assert.equal(loadConfig({ BACKUP_DIR: "/backups" }).backupDir, "/backups");
  assert.throws(
    () => loadConfig({ BACKUP_DIR: "  " }),
    (err) => err instanceof ConfigError && err.message.includes("BACKUP_DIR"),
  );
});

test("TC-40 REQ-19: the backup job does not start with a bad BACKUP_KEEP", (t) => {
  const root = tempDir(t);
  const dbPath = makeCatalog(path.join(root, "catalog.db"));
  const dir = path.join(root, "backups");
  fs.mkdirSync(dir);

  const run = spawnSync(process.execPath, [BACKUP], {
    env: { ...process.env, DB_PATH: dbPath, BACKUP_DIR: dir, BACKUP_KEEP: "0" },
    encoding: "utf8",
    timeout: 10000,
  });

  assert.equal(run.status, 1, run.stderr);
  assert.match(run.stderr, /backup did not start: BACKUP_KEEP/);
  assert.deepEqual(fs.readdirSync(dir), []);
});
