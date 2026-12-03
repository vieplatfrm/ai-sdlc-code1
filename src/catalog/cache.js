// In-process result cache around the catalog repository (ADR-02).
// Keys come from values that the service checked, so bad input makes no key.
const { performance } = require("node:perf_hooks");

const MAX_KEYS = 1000; // TH-04

// ttlS: the age at which a value expires. A read does not make it younger.
// now: milliseconds. The default clock does not jump when the system time changes.
function createCache({
  ttlS,
  maxKeys = MAX_KEYS,
  now = () => performance.now(),
}) {
  // A Map keeps the insert order, so the first key is the least recently used.
  const entries = new Map();

  return {
    get size() {
      return entries.size;
    },

    // The stored value of key, or the new result of load().
    read(key, load) {
      const time = now();
      let entry = entries.get(key);
      if (!entry || time >= entry.expires) {
        entry = { value: load(), expires: time + ttlS * 1000 };
      }
      entries.delete(key);
      entries.set(key, entry);
      if (entries.size > maxKeys) entries.delete(entries.keys().next().value);
      return entry.value;
    },
  };
}

// The same interface as the repository. Callers must not change a result.
function createCachedRepository(repository, cache) {
  const read = (query, load) => cache.read(JSON.stringify(query), load);

  return {
    countProducts({ category } = {}) {
      return read(["count", category], () =>
        repository.countProducts({ category }),
      );
    },

    listProducts({ category, limit, offset }) {
      return read(["list", category, limit, offset], () =>
        repository.listProducts({ category, limit, offset }),
      );
    },

    findProduct(id) {
      return read(["product", id], () => repository.findProduct(id));
    },

    listCategories() {
      return read(["categories"], () => repository.listCategories());
    },
  };
}

module.exports = { createCache, createCachedRepository };
