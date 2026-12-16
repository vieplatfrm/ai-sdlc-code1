// PBI 62 TC-84 (T-22, D-14): the rate limit of proxy counts each client address.
// Needs Linux with rootless Podman and a Compose provider. It starts the real
// compose.yaml as its own project, with its own image tags, volumes and free ports.
// It does not touch the project `shoplite`. A skip is not a pass.
const nodeTest = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const https = require("node:https");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const tls = require("node:tls");
const { execFileSync, spawnSync } = require("node:child_process");
const { once } = require("node:events");
const { setTimeout: sleep } = require("node:timers/promises");

const ROOT = path.join(__dirname, "..", "..");
const PROJECT = `shoplite-t22-${process.pid}`;
const TAG = `t22-test-${process.pid}`;
const LIMIT = 3;

const skip =
  spawnSync("podman", ["--version"]).error?.code === "ENOENT" &&
  "Podman is not there. A skip of TC-84 is not a pass.";

let dir;
let env;
let composeArgs;
let httpsPort;
let ca;
let clients;

const run = (cmd, args) =>
  execFileSync(cmd, args, { cwd: ROOT, env, encoding: "utf8", stdio: "pipe" });
const compose = (...args) => run("podman", [...composeArgs, ...args]);

async function freePorts() {
  const servers = [net.createServer().listen(0), net.createServer().listen(0)];
  await Promise.all(servers.map((s) => once(s, "listening")));
  const ports = servers.map((s) => s.address().port);
  servers.forEach((s) => s.close());
  return ports;
}

// 2 addresses of this host. A client connects to one of them, from that address.
// Not loopback: slirp4netns rewrites a loopback source address.
function clientAddresses() {
  const found = Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i.family === "IPv4" && !i.internal)
    .map((i) => i.address);
  return [...new Set(found)];
}

function get(from, headers = {}) {
  return new Promise((resolve, reject) => {
    const request = https.get(
      {
        host: from,
        localAddress: from,
        port: httpsPort,
        path: "/foundation",
        servername: "localhost",
        ca,
        agent: false,
        timeout: 5000,
        headers: { host: `localhost:${httpsPort}`, ...headers },
      },
      (res) => {
        res.resume();
        res.on("end", () => resolve(res.statusCode));
      },
    );
    request.on("timeout", () => request.destroy(new Error("timeout")));
    request.on("error", reject);
  });
}

// A TLS handshake with no HTTP request, so it does not count against a limit.
function handshake(address) {
  return new Promise((resolve, reject) => {
    const socket = tls.connect(
      { host: address, port: httpsPort, servername: "localhost", ca },
      () => {
        socket.destroy();
        resolve();
      },
    );
    socket.setTimeout(5000, () => socket.destroy(new Error("timeout")));
    socket.on("error", reject);
  });
}

async function waitForProxy() {
  const end = Date.now() + 60000;
  for (;;) {
    try {
      ca = compose(
        "exec",
        "-T",
        "proxy",
        "cat",
        "/data/caddy/pki/authorities/local/root.crt",
      );
      return await handshake(clients[0]);
    } catch (err) {
      if (Date.now() > end) throw err;
      await sleep(500);
    }
  }
}

if (!skip) {
  nodeTest.before(
    async () => {
      clients = clientAddresses();
      assert.ok(
        clients.length >= 2,
        `TC-84 needs 2 non-loopback IPv4 addresses, found: ${clients.join(", ")}`,
      );
      dir = fs.mkdtempSync(path.join(os.tmpdir(), "shoplite-t22-"));
      const override = path.join(dir, "limit.yaml");
      fs.writeFileSync(
        override,
        `services:\n  proxy:\n    environment:\n      RATE_LIMIT_EVENTS: "${LIMIT}"\n`,
      );
      const ports = await freePorts();
      httpsPort = ports[1];
      env = {
        ...process.env,
        DOCKER_CONFIG: dir,
        SHOPLITE_COMMIT: TAG,
        SITE_ADDRESS: "localhost",
        HTTP_PORT: String(ports[0]),
        HTTPS_PORT: String(httpsPort),
      };
      composeArgs = [
        "compose",
        "-p",
        PROJECT,
        "-f",
        "src/deploy/compose.yaml",
        "-f",
        override,
      ];
      run("systemctl", ["--user", "start", "podman.socket"]);
      compose("build");
      compose("up", "-d", "--wait", "--wait-timeout", "120");
      await waitForProxy();
    },
    { timeout: 600000 },
  );

  nodeTest.after(
    () => {
      if (!composeArgs) return;
      try {
        compose("down", "--volumes", "--timeout", "5");
      } finally {
        spawnSync("podman", [
          "rmi",
          "--ignore",
          `shoplite-app:${TAG}`,
          `shoplite-proxy:${TAG}`,
        ]);
        fs.rmSync(dir, { recursive: true, force: true });
      }
    },
    { timeout: 120000 },
  );
}

nodeTest.test(
  "PBI 62 TC-84 REQ-08 REQ-16: each client address has its own rate limit (D-14)",
  { skip },
  async () => {
    const [a, b] = clients;
    const first = [];
    for (let i = 0; i <= LIMIT; i += 1) first.push(await get(a));
    assert.deepEqual(first, [200, 200, 200, 429], `client A (${a})`);
    assert.equal(await get(b), 200, `client B (${b}), first request`);
    assert.equal(
      await get(a, { "x-forwarded-for": "203.0.113.7" }),
      429,
      `client A (${a}) with a false X-Forwarded-For`,
    );
  },
);
