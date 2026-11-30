const express = require("express");
const { loadConfig } = require("./config");
const { errorHandler } = require("./errors");

// deps: { config, logger }. Tests inject their own values.
function createApp(deps = {}) {
  const config = deps.config || loadConfig();
  const logger = deps.logger || console;

  const app = express();
  app.locals.config = config;
  app.use(express.json());

  app.get("/health", (req, res) => {
    res.json({ status: "ok" });
  });

  app.use(errorHandler(logger));

  return app;
}

module.exports = { createApp };
