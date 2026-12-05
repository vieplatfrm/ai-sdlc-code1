const { createApp } = require("./app");
const { loadConfig, ConfigError } = require("./config");
const { openDatabase } = require("./db/open");
const { createCatalogRepository } = require("./catalog/repository");
const { createProductSource, createSqliteLookup } = require("./cart/source");

function start() {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    if (!(err instanceof ConfigError)) throw err;
    console.error(`ShopLite did not start: ${err.message}`);
    process.exitCode = 1;
    return;
  }

  const port = Number(process.env.PORT) || 3000;
  const repository = createCatalogRepository(openDatabase(config.dbPath));
  // The cart reads through its own read-only connection (ADR-04, TH-09).
  const timeoutMs = config.cartSourceTimeoutMs;
  const cartSource = createProductSource({
    findStock: createSqliteLookup(config.dbPath, { timeoutMs }),
    timeoutMs,
  });
  const app = createApp({ config, repository, cartSource });
  const server = app.listen(port, () => {
    console.log(`ShopLite listening on port ${server.address().port}`);
  });
}

start();
