// Unit tests of the host helper of the end-to-end tests (PBI #62, T-11, TC-74).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { hostSetup, publishedPorts, sizeBytes } = require("./host");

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

function setup(t, home, env = {}) {
  const host = hostSetup({ HOME: home, ...env });
  t.after(() => host.cleanup());
  return host;
}

test("TC-74: with a host file, --env-file and the moved ports (F-01)", (t) => {
  const { home, file } = tempHome(t, "HTTP_PORT=9080\nHTTPS_PORT=9443\n");
  const host = setup(t, home);
  assert.equal(host.engine, "podman");
  assert.deepEqual(host.composeArgs, [...COMPOSE, "--env-file", file]);
  assert.deepEqual(host.ports, { http: "9080", https: "9443" });
});

test("TC-74: with no host file, no --env-file and ports 8080 and 8443", (t) => {
  const { home } = tempHome(t);
  const host = setup(t, home);
  assert.equal(host.engine, "podman");
  assert.deepEqual(host.composeArgs, COMPOSE);
  assert.deepEqual(host.ports, { http: "8080", https: "8443" });
});

test("TC-74: DOCKER_CONFIG is a new empty folder, removed by cleanup", (t) => {
  const { home } = tempHome(t);
  const host = setup(t, home, { DOCKER_CONFIG: home, KEEP: "yes" });
  const dir = host.env.DOCKER_CONFIG;
  assert.notEqual(dir, home);
  assert.deepEqual(fs.readdirSync(dir), []);
  assert.equal(host.env.KEEP, "yes");
  host.cleanup();
  assert.ok(!fs.existsSync(dir));
});

test("TC-56: the host ports of a `podman port` output", () => {
  const text =
    "80/tcp -> 0.0.0.0:8080\n8443/tcp -> 0.0.0.0:8443\n8443/tcp -> [::]:8443\n";
  assert.deepEqual(publishedPorts(text), ["8080", "8443"]);
  assert.deepEqual(publishedPorts(""), []);
  assert.throws(() => publishedPorts("unexpected line"), /unexpected line/);
});

test("TC-82: a log size of podman inspect in bytes", () => {
  assert.equal(sizeBytes("10MB"), 10e6);
  assert.equal(sizeBytes("10MiB"), 10 * 1024 * 1024);
  assert.equal(sizeBytes("512kB"), 512e3);
  // No limit is never a pass.
  for (const none of ["", "0B", "-1", undefined]) {
    assert.equal(sizeBytes(none), Infinity, String(none));
  }
});
