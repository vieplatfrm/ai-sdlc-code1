const { createApp } = require("./app");
const { loadConfig, ConfigError } = require("./config");
const { openDatabase } = require("./db/open");
const { createCatalogRepository } = require("./catalog/repository");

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
  const server = createApp({ config, repository }).listen(port, () => {
    console.log(`ShopLite listening on port ${server.address().port}`);
  });
}

start();
