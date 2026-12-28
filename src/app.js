const express = require("express");
const { createCartRouter } = require("./cart/router");
const { createCartService } = require("./cart/service");
const { createCartCodec } = require("./cart/payload");
const { createProductSource } = require("./cart/source");
const { placeOrder } = require("./checkout/orders");
const { createCheckoutRouter } = require("./checkout/router");
const { createCheckoutService } = require("./checkout/service");
const { loadConfig } = require("./config");
const { errorHandler } = require("./errors");
const { createApiRouter } = require("./catalog/api");
const { createCache, createCachedRepository } = require("./catalog/cache");
const { createCatalogService } = require("./catalog/service");
const { createWebRouter } = require("./catalog/web");
const { createOrdersRouter } = require("./orders/router");
const { viewOrder } = require("./orders/service");
const { createFoundationRouter } = require("./foundation/page");
const { staticFiles } = require("./static");

// The cart reads the repository with no cache (BR-06). cartSource replaces it.
function cartRouter({ config, logger, repository, cartSource }) {
  const source =
    cartSource ||
    createProductSource({
      findStock: (ids) => repository.findStock(ids),
      timeoutMs: config.cartSourceTimeoutMs,
    });
  const codec = createCartCodec({
    maxLines: config.cartMaxLines,
    ttlDays: config.cartTtlDays,
  });
  const maxLines = config.cartMaxLines;
  const service = createCartService({ source, codec, maxLines, logger });
  return createCartRouter({ service, ttlDays: config.cartTtlDays });
}

// deps: { config, logger, repository, db, now, cartSource }. Tests inject values.
// Without a repository, the app has no catalog or cart routes.
// now: the cache clock.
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
    app.use(createWebRouter({ ...options, cartTtlDays: config.cartTtlDays }));
    // Before the app body parser: the cart has its own body limit.
    const { cartSource, repository } = deps;
    app.use("/cart", cartRouter({ config, logger, repository, cartSource }));
    // The checkout reads prices and stock with no cache (BR-06).
    // placeOrder needs the database. Without it, a placement fails with 503.
    const store = {
      findMany: (ids) => repository.findStock(ids),
      placeOrder: (data) => placeOrder(deps.db, data),
    };
    const checkout = createCheckoutService({ store, logger });
    const maxLines = config.cartMaxLines;
    app.use(
      "/checkout",
      createCheckoutRouter({
        service: checkout,
        maxLines,
        ttlDays: config.cartTtlDays,
      }),
    );
  }

  // The order page reads the database only. It never writes (PBI #57).
  if (deps.db) {
    const service = {
      viewOrder: (input) =>
        viewOrder({ db: deps.db, log: (text) => logger.error(text) }, input),
    };
    app.use("/orders", createOrdersRouter({ service }));
  }

  // The thin page needs no repository (PBI #62).
  app.use(createFoundationRouter());
  app.use("/static", staticFiles());
  app.use(express.json());

  app.get("/health", (req, res) => {
    res.json({ status: "ok" });
  });

  app.use(errorHandler(logger));

  return app;
}

module.exports = { createApp };
