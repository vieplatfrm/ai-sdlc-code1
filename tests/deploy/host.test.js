// Unit tests of the host helper of the end-to-end tests (PBI #62, T-11, TC-74).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { hostSetup } = require("./host");

const COMPOSE = ["compose", "-p", "shoplite", "-f", "src/deploy/compose.yaml"];

// A temporary HOME. `text` is the content of its host file, if there is one.
function tempHome(t, text) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "e2e-host-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const dir = path.join(home, ".config", "shoplite");
  const file = path.join(dir, "demo.env");
  if (text !== undefined) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, text);
  }
  return { home, file };
}

test("TC-74: with a host file, --env-file and the moved ports (F-01)", (t) => {
  const { home, file } = tempHome(t, "HTTP_PORT=9080\nHTTPS_PORT=9443\n");
  const host = hostSetup({ HOME: home });
  assert.deepEqual(host.composeArgs, [...COMPOSE, "--env-file", file]);
  assert.deepEqual(host.ports, { http: "9080", https: "9443" });
});

test("TC-74: with no host file, no --env-file and ports 8080 and 8443", (t) => {
  const { home } = tempHome(t);
  const host = hostSetup({ HOME: home });
  assert.deepEqual(host.composeArgs, COMPOSE);
  assert.deepEqual(host.ports, { http: "8080", https: "8443" });
});
