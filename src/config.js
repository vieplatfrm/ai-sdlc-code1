// App settings from environment variables. Checked once at start (ADR-02, ADR-04).

const MAX_DATA_AGE_S = 300; // REQ-17: shown data is 5 minutes old or less.

class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = "ConfigError";
  }
}

// The largest delay of a Node timer and the largest SQLite busy timeout.
const MAX_CART_VALUE = 2 ** 31 - 1;

function wholeNumber(env, name, fallback, min, max) {
  const raw = env[name];
  if (raw === undefined) return fallback;
  const text = String(raw).trim();
  const value = Number(text);
  if (!/^-?\d+$/.test(text) || value < min || value > max) {
    throw new ConfigError(
      `${name} must be a whole number from ${min} to ${max}, got "${raw}"`,
    );
  }
  return value;
}

// The Unix socket of the app (PBI #62, ADR-05). null: the app listens on TCP.
// Linux permits a socket path of 107 bytes or less.
function socketPath(env) {
  const raw = env.APP_SOCKET;
  if (raw === undefined) return null;
  if (!/^\/\S+$/.test(raw) || Buffer.byteLength(raw) > 107) {
    throw new ConfigError(
      `APP_SOCKET must be an absolute path with no space, 107 bytes or less, got "${raw}"`,
    );
  }
  return raw;
}

function loadConfig(env = process.env) {
  const pageSize = wholeNumber(env, "PAGE_SIZE", 20, 1, 20);
  const cacheTtlS = wholeNumber(env, "CACHE_TTL_S", 60, 1, MAX_DATA_AGE_S);
  const httpMaxAgeS = wholeNumber(env, "HTTP_MAX_AGE_S", 60, 0, MAX_DATA_AGE_S);
  if (cacheTtlS + httpMaxAgeS > MAX_DATA_AGE_S) {
    throw new ConfigError(
      `CACHE_TTL_S + HTTP_MAX_AGE_S must be ${MAX_DATA_AGE_S} or less, got ${cacheTtlS + httpMaxAgeS}`,
    );
  }
  const dbPath = env.DB_PATH === undefined ? "catalog.db" : env.DB_PATH.trim();
  if (dbPath === "") {
    throw new ConfigError("DB_PATH must not be empty");
  }
  // PBI #62: the daily backup job (REQ-18, REQ-19).
  const backupDir =
    env.BACKUP_DIR === undefined ? "backups" : env.BACKUP_DIR.trim();
  if (backupDir === "") {
    throw new ConfigError("BACKUP_DIR must not be empty");
  }
  const backupKeep = wholeNumber(env, "BACKUP_KEEP", 7, 1, 365);
  // PBI #2: the cart limits (REQ-06, REQ-05, REQ-19).
  const cartValue = (name, fallback) =>
    wholeNumber(env, name, fallback, 1, MAX_CART_VALUE);
  // PBI #55: how often the app deletes old orders (REQ-16).
  const cleanupIntervalMin = wholeNumber(
    env,
    "CLEANUP_INTERVAL_MIN",
    60,
    1,
    1440,
  );
  const appSocket = socketPath(env);
  return Object.freeze({
    appSocket,
    pageSize,
    cacheTtlS,
    httpMaxAgeS,
    dbPath,
    cartMaxLines: cartValue("CART_MAX_LINES", 50),
    cartTtlDays: cartValue("CART_TTL_DAYS", 30),
    cartSourceTimeoutMs: cartValue("CART_SOURCE_TIMEOUT_MS", 3000),
    backupDir,
    backupKeep,
    cleanupIntervalMin,
  });
}

module.exports = { loadConfig, ConfigError, MAX_DATA_AGE_S };
