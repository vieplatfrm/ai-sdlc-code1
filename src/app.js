const express = require("express");
const { loadConfig } = require("./config");
const { errorHandler } = require("./errors");
const { createApiRouter } = require("./catalog/api");
const { createCache, createCachedRepository } = require("./catalog/cache");
const { createCatalogService } = require("./catalog/service");
const { createWebRouter } = require("./catalog/web");
const { staticFiles } = require("./static");

// deps: { config, logger, repository, now }. Tests inject their own values.
// Without a repository, the app has no catalog routes. now: the cache clock.
function createApp(deps = {}) {
  const config = deps.config || loadConfig();
  const logger = deps.logger || console;

  const app = express();
  app.locals.config = config;

  // Before the body parser: a write request gets 405, not a body error.
  if (deps.repository) {
    const cache = createCache({ ttlS: config.cacheTtlS, now: deps.now });
    const service = createCatalogService({
      repository: createCachedRepository(deps.repository, cache),
      pageSize: config.pageSize,
    });
    const options = { service, maxAgeS: config.httpMaxAgeS };
    app.use("/api", createApiRouter(options));
    app.use(createWebRouter(options));
  }

  app.use("/static", staticFiles());
  app.use(express.json());

  app.get("/health", (req, res) => {
    res.json({ status: "ok" });
  });

  app.use(errorHandler(logger));

  return app;
}

module.exports = { createApp };
