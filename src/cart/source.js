// The product source of the cart (ADR-04). It reads current price and stock
// with no cache (BR-06) and fails when no answer comes in time (TH-06).
const Database = require("better-sqlite3");
const { createCatalogRepository } = require("../catalog/repository");

class SourceTimeoutError extends Error {
  constructor(timeoutMs) {
    super(`The product source gave no answer in ${timeoutMs} ms`);
    this.name = "SourceTimeoutError";
  }
}

// A read-only connection, so the cart cannot write the catalog (TH-09).
// timeoutMs: how long SQLite waits for a lock. The timer of findMany cannot
// stop this wait, because the call blocks the event loop.
// The file opens on the first call. A failed open is tried again.
function createSqliteLookup(file, { timeoutMs }) {
  let repository;

  function open() {
    const db = new Database(file, {
      readonly: true,
      fileMustExist: true,
      timeout: timeoutMs,
    });
    try {
      return createCatalogRepository(db);
    } catch (err) {
      db.close();
      throw err;
    }
  }

  return (ids) => {
    repository ??= open();
    return repository.findStock(ids);
  };
}

// findStock(ids): gives rows, or a promise of rows for a remote source.
function createProductSource({ findStock, timeoutMs }) {
  return {
    // ids: checked product IDs. A missing product gives no row (REQ-18).
    async findMany(ids) {
      let timer;
      const timeout = new Promise((resolve, reject) => {
        timer = setTimeout(
          () => reject(new SourceTimeoutError(timeoutMs)),
          timeoutMs,
        );
      });
      const answer = new Promise((resolve) => resolve(findStock(ids)));
      try {
        return await Promise.race([answer, timeout]);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

module.exports = {
  createProductSource,
  createSqliteLookup,
  SourceTimeoutError,
};
