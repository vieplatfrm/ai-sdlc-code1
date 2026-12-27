const fs = require("node:fs");
const { startCleanup } = require("./checkout/cleanup");
const { createApp } = require("./app");
const { loadConfig, ConfigError } = require("./config");
const { openDatabase } = require("./db/open");
const { createCatalogRepository } = require("./catalog/repository");
const { createProductSource, createSqliteLookup } = require("./cart/source");

// A killed process leaves its socket file, and listen fails on it (ADR-05).
// Remove only a socket: a wrong APP_SOCKET must not delete another file.
function removeOldSocket(file) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return;
  if (!stat.isSocket()) {
    throw new ConfigError(`APP_SOCKET "${file}" exists and is not a socket`);
  }
  fs.unlinkSync(file);
}

function start() {
  let config;
  try {
    config = loadConfig();
    if (config.appSocket) removeOldSocket(config.appSocket);
  } catch (err) {
    if (!(err instanceof ConfigError)) throw err;
    console.error(`ShopLite did not start: ${err.message}`);
    process.exitCode = 1;
    return;
  }

  const port = Number(process.env.PORT) || 3000;
  const db = openDatabase(config.dbPath);
  const repository = createCatalogRepository(db);
  startCleanup({ db, intervalMs: config.cleanupIntervalMin * 60 * 1000 });
  // The cart reads through its own read-only connection (ADR-04, TH-09).
  const timeoutMs = config.cartSourceTimeoutMs;
  const cartSource = createProductSource({
    findStock: createSqliteLookup(config.dbPath, { timeoutMs }),
    timeoutMs,
  });
  const app = createApp({ config, repository, db, cartSource });
  const { appSocket } = config;
  const server = app.listen(appSocket || port, () => {
    if (appSocket) {
      fs.chmodSync(appSocket, 0o660);
      console.log(`ShopLite listening on socket ${appSocket}`);
    } else {
      console.log(`ShopLite listening on port ${server.address().port}`);
    }
  });
}

start();
