// The order cleanup (PBI #55, REQ-16, ADR-08): one run at start, then on a timer.
const { deleteOlderThan } = require("./orders");

const RETENTION_S = 30 * 24 * 60 * 60;

// now: gives epoch seconds. Tests inject it.
function startCleanup({
  db,
  intervalMs,
  logger = console,
  now = () => Math.floor(Date.now() / 1000),
}) {
  const run = () => {
    try {
      const deleted = deleteOlderThan(db, now() - RETENTION_S);
      if (deleted > 0) logger.info(`Order cleanup deleted ${deleted} orders`);
    } catch (err) {
      // The log holds the error name only, never a delivery detail (TH-06).
      logger.error("Order cleanup failed", err.name);
    }
  };
  run();
  const timer = setInterval(run, intervalMs);
  timer.unref(); // The timer must not keep the process alive.
  return { timer, stop: () => clearInterval(timer) };
}

module.exports = { startCleanup, RETENTION_S };
