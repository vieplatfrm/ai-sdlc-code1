const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createCache,
  createCachedRepository,
} = require("../../src/catalog/cache");
const { createCatalogRepository } = require("../../src/catalog/repository");
const { createCatalogService } = require("../../src/catalog/service");
const { catalogDb } = require("./catalog-db");

function fakeClock() {
  let ms = 0;
  return { now: () => ms, advance: (seconds) => (ms += seconds * 1000) };
}

// A load function that counts its calls.
function counter() {
  const load = () => (load.calls += 1);
  load.calls = 0;
  return load;
}

function cachedCatalog() {
  const clock = fakeClock();
  const db = catalogDb([{ name: "Blue mug", categories: ["Kitchen"] }]);
  const cache = createCache({ ttlS: 60, now: clock.now });
  const repository = createCachedRepository(createCatalogRepository(db), cache);
  const service = createCatalogService({ repository, pageSize: 20 });
  return { clock, db, cache, repository, service };
}

test("TC-30 REQ-17: a hit at 59 s, a new read at 60 s", () => {
  const clock = fakeClock();
  const cache = createCache({ ttlS: 60, now: clock.now });
  const load = counter();
  assert.equal(cache.read("a", load), 1);
  clock.advance(59);
  assert.equal(cache.read("a", load), 1);
  clock.advance(1);
  assert.equal(cache.read("a", load), 2);
  assert.equal(load.calls, 2);
});

test("TC-32 REQ-17: 1001 keys leave 1000, without the oldest (TH-04)", () => {
  const cache = createCache({ ttlS: 60 });
  const load = counter();
  for (let i = 0; i <= 1000; i += 1) cache.read(`key ${i}`, load);
  assert.equal(cache.size, 1000);
  cache.read("key 1", load);
  assert.equal(load.calls, 1001);
  cache.read("key 0", load);
  assert.equal(load.calls, 1002);
});

test("REQ-17: a read keeps a key, so the least recently used one goes", () => {
  const cache = createCache({ ttlS: 60, maxKeys: 2 });
  const load = counter();
  for (const key of ["a", "b", "a", "c", "a"]) cache.read(key, load);
  assert.equal(load.calls, 3);
  cache.read("b", load);
  assert.equal(load.calls, 4);
});

test("REQ-17: a failed read is not stored", () => {
  const cache = createCache({ ttlS: 60 });
  const fail = () => {
    throw new Error("database is busy");
  };
  assert.throws(() => cache.read("a", fail), /database is busy/);
  assert.equal(cache.size, 0);
  assert.equal(
    cache.read("a", () => "ok"),
    "ok",
  );
});

test("TC-33 REQ-17: each validated query has its own key", () => {
  const { cache, repository } = cachedCatalog();
  const queries = [
    () => repository.countProducts(),
    () => repository.countProducts({ category: "kitchen" }),
    () => repository.listProducts({ limit: 20, offset: 0 }),
    () => repository.listProducts({ limit: 20, offset: 20 }),
    () =>
      repository.listProducts({ category: "kitchen", limit: 20, offset: 0 }),
    () => repository.findProduct(1),
    () => repository.findProduct(2),
    () => repository.listCategories(),
  ];
  const first = queries.map((query) => query());
  assert.equal(cache.size, queries.length);
  assert.deepEqual(
    queries.map((query) => query()),
    first,
  );
  assert.equal(cache.size, queries.length);
});

test("TC-33 TC-28 REQ-17: bad input makes no key (TH-04)", () => {
  const { cache, service } = cachedCatalog();
  service.listProducts({ page: "abc" });
  service.listProducts({ page: "10001" });
  service.listProducts({ category: "a'b" });
  service.listProducts({ category: ["kitchen"] });
  service.getProduct("1;DROP TABLE x");
  assert.equal(cache.size, 0);
});

test("REQ-17: categories show a change after the TTL", () => {
  const { clock, db, service } = cachedCatalog();
  assert.equal(service.listCategories()[0].name, "Kitchen");
  db.prepare("UPDATE categories SET name = 'Cooking'").run();
  assert.equal(service.listCategories()[0].name, "Kitchen");
  clock.advance(60);
  assert.equal(service.listCategories()[0].name, "Cooking");
});
