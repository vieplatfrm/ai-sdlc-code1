// TC-80: the port check from another host (PBI #62, T-15, REQ-08, TH-17).
// Local TCP servers and a fake connector. No Docker.
const { describe, test } = require("node:test");
const assert = require("node:assert/strict");
const net = require("node:net");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { checkPorts } = require("./remote-ports");

const env = {
  SHOPLITE_HOST: "demo.test",
  HTTP_PORT: "8080",
  HTTPS_PORT: "8443",
};
const correct = { 8080: "accepted", 8443: "accepted", 3000: "ECONNREFUSED" };

async function check(values, results = correct) {
  const lines = [];
  const calls = [];
  const code = await checkPorts({
    env: values,
    connect: async (host, port) => {
      calls.push(`${host}:${port}`);
      return results[port];
    },
    log: (line) => lines.push(line),
  });
  return { code, calls, output: lines.join("\n") };
}

describe("TC-80 values", () => {
  for (const name of Object.keys(env)) {
    for (const value of [undefined, "", "  "]) {
      test(`${name}=${JSON.stringify(value)} fails with no connection`, async () => {
        const r = await check({ ...env, [name]: value });
        assert.equal(r.code, 1);
        assert.deepEqual(r.calls, []);
        assert.match(r.output, new RegExp(`FAIL ${name}: `));
      });
    }
  }

  for (const value of ["abc", "0", "65536", "80.5"]) {
    test(`HTTP_PORT=${value} is not a port`, async () => {
      const r = await check({ ...env, HTTP_PORT: value });
      assert.equal(r.code, 1);
      assert.deepEqual(r.calls, []);
      assert.match(r.output, /FAIL HTTP_PORT: /);
    });
  }
});

describe("TC-80 results", () => {
  test("all correct exits 0, with one line for each port", async () => {
    const r = await check(env);
    assert.equal(r.code, 0);
    assert.deepEqual(r.calls.sort(), [
      "demo.test:3000",
      "demo.test:8080",
      "demo.test:8443",
    ]);
    assert.equal(
      r.output,
      [
        "PASS port 8080 (HTTP): accepted",
        "PASS port 8443 (HTTPS): accepted",
        "PASS port 3000 (app): ECONNREFUSED",
      ].join("\n"),
    );
  });

  const cases = [
    ["HTTP refused", 8080, "ECONNREFUSED", "HTTP"],
    ["HTTPS refused", 8443, "ECONNREFUSED", "HTTPS"],
    ["3000 accepted", 3000, "accepted", "app"],
    ["3000 timeout", 3000, "timeout", "app"],
    ["3000 other error", 3000, "EHOSTUNREACH", "app"],
  ];
  for (const [name, port, result, label] of cases) {
    test(`${name} exits 1 and names the port and the result`, async () => {
      const r = await check(env, { ...correct, [port]: result });
      assert.equal(r.code, 1);
      assert.equal(r.calls.length, 3);
      assert.equal(r.output.match(/^FAIL /gm).length, 1);
      assert.match(
        r.output,
        new RegExp(`^FAIL port ${port} \\(${label}\\): ${result},`, "m"),
      );
    });
  }
});

describe("TC-80 command with local TCP servers", () => {
  const listen = (port) =>
    new Promise((resolve, reject) => {
      const server = net.createServer((socket) => socket.destroy());
      server.once("error", reject);
      server.listen(port, "127.0.0.1", () => resolve(server));
    });
  const command = (values) =>
    new Promise((resolve) => {
      execFile(
        process.execPath,
        [path.join(__dirname, "remote-ports.js")],
        { env: values, timeout: 20000 },
        (error, stdout) => resolve({ code: error ? error.code : 0, stdout }),
      );
    });

  test("missing port variables fail, with no fallback to 80 or 443", async () => {
    const r = await command({ SHOPLITE_HOST: "127.0.0.1" });
    assert.equal(r.code, 1);
    assert.match(r.stdout, /FAIL HTTP_PORT: /);
    assert.match(r.stdout, /FAIL HTTPS_PORT: /);
    assert.doesNotMatch(r.stdout, /port (80|443) /);
  });

  test("an open app port fails", async (t) => {
    // Port 3000 is fixed. If another process holds it, it is open already.
    const app = await listen(3000).catch((e) => {
      if (e.code !== "EADDRINUSE") throw e;
      return null;
    });
    const http = await listen(0);
    const https = await listen(0);
    t.after(() => [app, http, https].forEach((s) => s?.close()));
    const r = await command({
      SHOPLITE_HOST: "127.0.0.1",
      HTTP_PORT: String(http.address().port),
      HTTPS_PORT: String(https.address().port),
    });
    assert.equal(r.code, 1);
    assert.match(r.stdout, /PASS port \d+ \(HTTP\): accepted/);
    assert.match(r.stdout, /PASS port \d+ \(HTTPS\): accepted/);
    assert.match(r.stdout, /FAIL port 3000 \(app\): /);
  });
});
