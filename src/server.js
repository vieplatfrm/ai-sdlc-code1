const { createApp } = require("./app");
const { loadConfig, ConfigError } = require("./config");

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
  createApp({ config }).listen(port, () => {
    console.log(`ShopLite listening on port ${port}`);
  });
}

start();
