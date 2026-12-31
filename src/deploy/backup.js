// The daily backup job of the `backup` service (PBI #62, REQ-18, REQ-19, TH-19).
// It writes 1 copy of the catalog for each UTC day, with 0 order rows,
// and keeps the newest copies. Run: node src/deploy/backup.js
const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");
const { loadConfig, ConfigError } = require("../config");

const HOUR_MS = 60 * 60 * 1000;
const COPY_PATTERN = /^shoplite-\d{4}-\d{2}-\d{2}\.db$/;
// SQLite can write these files next to the copy while it is open.
const SIDE_FILES = ["", "-wal", "-shm", "-journal"];

function copyName(now) {
  return `shoplite-${now.toISOString().slice(0, 10)}.db`;
}

function removeTemp(tmp) {
  for (const suffix of SIDE_FILES) fs.rmSync(tmp + suffix, { force: true });
}

// Remove order rows and their free pages from the copy (TH-19).
// PBI #55 adds `orders` and `order_lines`. An old file has no such tables.
function cleanCopy(file) {
  const db = new Database(file);
  try {
    // One self-contained file: no WAL file to copy or to leak data.
    db.pragma("journal_mode = DELETE");
    db.pragma("secure_delete = ON");
    const hasTable = (name) =>
      db
        .prepare(
          "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?",
        )
        .get(name);
    // Children first: the copy must not depend on the foreign key setting.
    // PBI #56 adds `payments`. An old file has none of these tables.
    for (const table of ["payments", "order_lines", "orders"]) {
      if (hasTable(table)) db.exec(`DELETE FROM ${table}`);
    }
    db.exec("VACUUM");
  } finally {
    db.close();
  }
}

// Delete all copies except the newest `keep`. Other files stay (REQ-19).
function pruneCopies(dir, keep) {
  const copies = fs
    .readdirSync(dir)
    .filter((name) => COPY_PATTERN.test(name))
    .sort();
  for (const name of copies.slice(0, Math.max(copies.length - keep, 0))) {
    fs.rmSync(path.join(dir, name), { force: true });
  }
}

// Make the copy of the UTC day of `now` if it does not exist. Returns its path.
// afterCopy is a test hook that runs before the rename.
async function runBackup({ dbPath, dir, keep, now = new Date(), afterCopy }) {
  const target = path.join(dir, copyName(now));
  if (!fs.existsSync(target)) {
    const tmp = `${target}.tmp`;
    removeTemp(tmp);
    try {
      const source = new Database(dbPath, {
        readonly: true,
        fileMustExist: true,
      });
      try {
        await source.backup(tmp);
      } finally {
        source.close();
      }
      cleanCopy(tmp);
      if (afterCopy) afterCopy(tmp);
      // A half copy never has the final name.
      fs.renameSync(tmp, target);
    } finally {
      removeTemp(tmp);
    }
  }
  pruneCopies(dir, keep);
  return target;
}

// Runs once at start and then each hour. An error is logged with its message
// only, and the next hour tries again.
function createBackupJob({
  dbPath,
  dir,
  keep,
  clock = () => new Date(),
  log = console.log,
  schedule = setInterval,
}) {
  async function tick() {
    const now = clock();
    const exists = fs.existsSync(path.join(dir, copyName(now)));
    try {
      const copy = await runBackup({ dbPath, dir, keep, now });
      if (!exists) log(`backup ok: ${path.basename(copy)}`);
    } catch (err) {
      log(`backup failed: ${err.message}`);
    }
  }

  async function start() {
    await tick();
    schedule(tick, HOUR_MS);
  }

  return { tick, start };
}

function main() {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    if (!(err instanceof ConfigError)) throw err;
    console.error(`backup did not start: ${err.message}`);
    process.exitCode = 1;
    return;
  }
  // Node as PID 1 in a container does not stop on SIGTERM without a handler.
  process.on("SIGTERM", () => process.exit(0));
  const job = createBackupJob({
    dbPath: config.dbPath,
    dir: config.backupDir,
    keep: config.backupKeep,
  });
  job.start().catch((err) => {
    console.error(`backup failed: ${err.message}`);
    process.exitCode = 1;
  });
}

if (require.main === module) main();

module.exports = { runBackup, createBackupJob, copyName, HOUR_MS };
