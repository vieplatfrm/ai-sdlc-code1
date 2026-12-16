// PBI 62 TC-83 (T-22, ADR-05): app listens on a Unix socket when APP_SOCKET is set.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn, spawnSync } = require("node:child_process");
const { once } = require("node:events");
const { loadConfig, ConfigError } = require("../../src/config");

const SERVER = path.join(__dirname, "..", "..", "src", "server.js");

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shoplite-sock-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function environment(dir, extra) {
  const env = {
    ...process.env,
    DB_PATH: path.join(dir, "catalog.db"),
    PORT: "0",
  };
  delete env.APP_SOCKET;
  return { ...env, ...extra };
}

async function start(t, env) {
  const server = spawn(process.execPath, [SERVER], { env });
  t.after(async () => {
    if (server.exitCode !== null || server.signalCode !== null) return;
    server.kill();
    await once(server, "exit");
  });
  const [line] = await once(server.stdout, "data", {
    signal: AbortSignal.timeout(10000),
  });
  return { server, line: String(line) };
}

function health(socketPath) {
  return new Promise((resolve, reject) => {
    http
      .get({ socketPath, path: "/health", agent: false }, (res) => {
        res.resume();
        resolve(res.statusCode);
      })
      .on("error", reject);
  });
}

test("TC-83 REQ-10: APP_SOCKET unset gives the TCP listener", async (t) => {
  const { line } = await start(t, environment(tempDir(t)));
  const port = /listening on port (\d+)/.exec(line)[1];
  const res = await fetch(`http://127.0.0.1:${port}/health`);
  assert.equal(res.status, 200);
});

test("TC-83 REQ-10: a valid APP_SOCKET gives a 0660 socket and no TCP listener", async (t) => {
  const dir = tempDir(t);
  const socket = path.join(dir, "app.sock");
  const { line } = await start(t, environment(dir, { APP_SOCKET: socket }));
  assert.equal(line.trim(), `ShopLite listening on socket ${socket}`);
  assert.equal(await health(socket), 200);
  const stat = fs.statSync(socket);
  assert.ok(stat.isSocket());
  assert.equal(stat.mode & 0o777, 0o660);
});

test("TC-83 REQ-10: the socket file of a killed process is replaced (REQ-09)", async (t) => {
  const dir = tempDir(t);
  const env = environment(dir, { APP_SOCKET: path.join(dir, "app.sock") });
  const { server } = await start(t, env);
  server.kill("SIGKILL");
  await once(server, "exit");
  assert.ok(fs.statSync(env.APP_SOCKET).isSocket(), "the old file is there");
  await start(t, env);
  assert.equal(await health(env.APP_SOCKET), 200);
  assert.equal(fs.statSync(env.APP_SOCKET).mode & 0o777, 0o660);
});

test("a file that is not a socket is not removed", (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, "app.sock");
  fs.writeFileSync(file, "keep");
  const result = spawnSync(process.execPath, [SERVER], {
    env: environment(dir, { APP_SOCKET: file }),
    encoding: "utf8",
    timeout: 10000,
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /APP_SOCKET/);
  assert.equal(fs.readFileSync(file, "utf8"), "keep");
});

for (const value of ["", "app.sock", "/run/a b.sock", `/${"a".repeat(108)}`]) {
  test(`TC-83 REQ-10: APP_SOCKET "${value}" stops the start`, (t) => {
    assert.throws(() => loadConfig({ APP_SOCKET: value }), ConfigError);
    const result = spawnSync(process.execPath, [SERVER], {
      env: environment(tempDir(t), { APP_SOCKET: value }),
      encoding: "utf8",
      timeout: 10000,
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /ShopLite did not start: APP_SOCKET/);
  });
}
