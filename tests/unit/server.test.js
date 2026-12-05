// The real server process reads the database in DB_PATH.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const { openDatabase } = require("../../src/db/open");
const { addProduct } = require("./catalog-db");

const SERVER = path.join(__dirname, "..", "..", "src", "server.js");

test("the server serves the catalog from DB_PATH", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shoplite-"));
  const file = path.join(dir, "catalog.db");
  const db = openDatabase(file);
  addProduct(db, { name: "Blue mug" });
  db.close();
  const server = spawn(process.execPath, [SERVER], {
    env: { ...process.env, PORT: "0", DB_PATH: file },
  });
  t.after(async () => {
    server.kill();
    await once(server, "exit");
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const [line] = await once(server.stdout, "data", {
    signal: AbortSignal.timeout(10000),
  });
  const port = /port (\d+)/.exec(String(line))[1];
  const response = await fetch(`http://127.0.0.1:${port}/api/products`);
  const body = await response.json();
  assert.equal(body.products[0].name, "Blue mug");

  const cart = {
    v: 1,
    changed: Math.floor(Date.now() / 1000),
    lines: [[1, 1]],
  };
  const view = await fetch(`http://127.0.0.1:${port}/cart/view`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ cart }),
  });
  assert.match(await view.text(), /Total: 1\.00 EUR/);
});
