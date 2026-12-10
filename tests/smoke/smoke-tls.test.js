// Unit tests of the smoke file and its TLS rule (PBI #62 T-07, TC-26 to TC-29).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const https = require("node:https");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { builtinModules } = require("node:module");
const { spawnSync, execFileSync } = require("node:child_process");

const SMOKE = path.join(__dirname, "../../src/deploy/smoke.js");
const smoke = require(SMOKE);

function listen(server) {
  return new Promise((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve(server.address().port)),
  );
}

// Module names that the file loads, by require() and import.
function loadedModules(source) {
  const found = [];
  const pattern =
    /\brequire\(\s*["']([^"']+)["']\s*\)|\bfrom\s+["']([^"']+)["']|\bimport\(\s*["']([^"']+)["']\s*\)/g;
  for (const m of source.matchAll(pattern)) found.push(m[1] || m[2] || m[3]);
  return found;
}

test("TC-26: smoke.js loads only built-in modules", () => {
  const mods = loadedModules(fs.readFileSync(SMOKE, "utf8"));
  assert.ok(mods.length > 0);
  for (const m of mods) {
    const name = m.replace(/^node:/, "");
    assert.ok(builtinModules.includes(name), `${m} is not built in`);
  }
});

test("TC-27: smoke.js runs alone in a folder with no node_modules", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "smoke-"));
  const copy = path.join(dir, "smoke.js");
  fs.copyFileSync(SMOKE, copy);
  // A temporary HOME and no port variables: the host values do not apply.
  const result = spawnSync(process.execPath, [copy], {
    env: { HOME: dir, SMOKE_BASE_URL: "http://127.0.0.1:1" },
    encoding: "utf8",
    timeout: 20000,
  });
  fs.rmSync(dir, { recursive: true, force: true });
  assert.equal(result.status, 1);
  assert.doesNotMatch(result.stderr, /Cannot find module/);
  assert.equal(result.stdout.trim().split("\n").length, 5);
});

test("TC-28: only localhost skips the certificate check", () => {
  const cases = {
    localhost: false,
    "example.org": true,
    "localhost.example.org": true,
    "127.0.0.1": true,
    "localhost.": true,
  };
  for (const [host, reject] of Object.entries(cases)) {
    assert.equal(smoke.tlsOptions(host).rejectUnauthorized, reject, host);
  }
});

// A self-signed certificate for the local HTTPS server.
function selfSigned() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cert-"));
  try {
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-days",
        "1",
        "-subj",
        "/CN=localhost",
        "-keyout",
        path.join(dir, "k.pem"),
        "-out",
        path.join(dir, "c.pem"),
      ],
      { stdio: "ignore" },
    );
    return {
      key: fs.readFileSync(path.join(dir, "k.pem")),
      cert: fs.readFileSync(path.join(dir, "c.pem")),
    };
  } catch {
    return null;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test("TC-29: a self-signed certificate is accepted only for localhost", async (t) => {
  const pair = selfSigned();
  if (!pair) return t.skip("openssl is not available");
  const server = https.createServer(pair, (req, res) => {
    res.writeHead(200);
    res.end(JSON.stringify({ status: "ok" }));
  });
  const port = await listen(server);
  const lookup = (host, opts, cb) =>
    cb(
      null,
      opts && opts.all ? [{ address: "127.0.0.1", family: 4 }] : "127.0.0.1",
      4,
    );
  try {
    const good = await smoke.get(`https://localhost:${port}/health`, {
      timeoutMs: 2000,
    });
    assert.equal(good.status, 200);
    await assert.rejects(
      smoke.get(`https://example.org:${port}/health`, {
        timeoutMs: 2000,
        lookup,
        servername: "example.org",
      }),
      /certificate|self.signed|altnames/i,
    );
    const lines = [];
    const code = await smoke.run({
      baseUrl: `https://example.org:${port}`,
      httpUrl: `http://127.0.0.1:1/`,
      requestOptions: { lookup, servername: "example.org" },
      out: (l) => lines.push(l),
    });
    assert.equal(code, 1);
    assert.match(lines[0], /^FAIL health: .*(certificate|self.signed)/i);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
