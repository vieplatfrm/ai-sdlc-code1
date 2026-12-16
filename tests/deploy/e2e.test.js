// End-to-end tests of the deploy on Docker (PBI #62, T-08, T-11).
// REQ-02 (TC-48 to TC-52, TC-75), REQ-08 (TC-56), REQ-09 (TC-57, TC-58), REQ-15 (TC-62),
// REQ-20 (TC-64), REQ-21 (TC-65, TC-66).
// They deploy the committed code to the host, so they run only when SHOPLITE_E2E=1.
// They need Docker and 2 free host ports for the proxy: 80 and 443, or the values of
// HTTP_PORT and HTTPS_PORT. They skip with a message when Docker is not there.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { execFile, spawnSync } = require("node:child_process");
const { get } = require("../../src/deploy/smoke.js");
const { hostSetup } = require("./host");
const { secretScan } = require("./secret-scan");
const { watchOutbound } = require("./outbound");

const ROOT = path.join(__dirname, "..", "..");
const { composeArgs, ports } = hostSetup();
const hasDocker =
  spawnSync("docker", ["info"], { stdio: "ignore" }).status === 0;
const skip = !hasDocker
  ? "Docker is not available: skip the end-to-end test"
  : !process.env.SHOPLITE_E2E
    ? "Set SHOPLITE_E2E=1 to run this test"
    : false;
const opts = { skip, timeout: 900000 };

const run = (cmd, args, extra = {}) =>
  spawnSync(cmd, args, { cwd: ROOT, encoding: "utf8", ...extra });
const commit = () => run("git", ["rev-parse", "--short", "HEAD"]).stdout.trim();
const compose = (...args) =>
  run("docker", [...composeArgs, ...args], {
    env: { ...process.env, SHOPLITE_COMMIT: commit() },
  });
const exec = (service, ...cmd) => compose("exec", "-T", service, ...cmd);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function connect(host, port, timeoutMs = 5000) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const done = (result) => {
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(timeoutMs, () => done("timeout"));
    socket.on("connect", () => done("accepted"));
    socket.on("error", (e) => done(e.code));
  });
}

async function healthStatus() {
  // Not fetch: it rejects the local certificate of the proxy.
  const url = `https://localhost:${ports.https}/health`;
  const r = await get(url).catch(() => null);
  return r ? r.status : 0;
}

let deploy;

before(() => {
  if (skip) return;
  const start = Date.now();
  const r = run("sh", ["src/deploy/deploy.sh"], { timeout: 600000 });
  deploy = { ...r, seconds: (Date.now() - start) / 1000 };
});

after(() => {
  // Leave the host as the deploy made it. Stop only what a test stopped.
  if (!skip) compose("up", "-d", "--wait", "--wait-timeout", "120");
});

test(
  "TC-52 deploy on a clean host: 3 services run, app is healthy",
  opts,
  () => {
    assert.equal(deploy.status, 0, deploy.stderr);
    assert.match(deploy.stdout, new RegExp(`deployed ${commit()}`));
    assert.ok(deploy.seconds <= 600, `deploy took ${deploy.seconds} s`);
    const ps = compose("ps", "--format", "json").stdout.trim().split("\n");
    const rows = ps.map((line) => JSON.parse(line));
    assert.equal(rows.filter((r) => r.State === "running").length, 3);
    assert.equal(rows.find((r) => r.Service === "app").Health, "healthy");
  },
);

test(
  "TC-75 moved ports: deploy and smoke pass, the other service stays (F-01)",
  opts,
  async (t) => {
    if (ports.http === "80" || ports.https === "443") {
      return t.skip("The host does not move both proxy ports");
    }
    assert.equal(deploy.status, 0, deploy.stderr);
    // The smoke command must find the ports in the host file by itself.
    const env = { ...process.env };
    delete env.HTTP_PORT;
    delete env.HTTPS_PORT;
    const smoke = run("node", ["src/deploy/smoke.js"], {
      env,
      timeout: 60000,
    });
    assert.equal(smoke.status, 0, smoke.stdout);
    assert.equal(smoke.stdout.match(/^PASS /gm).length, 5);
    const up = compose("ps", "--services", "--filter", "status=running");
    assert.deepEqual(up.stdout.trim().split("\n").sort(), [
      "app",
      "backup",
      "proxy",
    ]);
    // TC-56 shows that ShopLite does not publish 80 or 443 here.
    // So an answer on these ports comes from the other service.
    assert.equal(await connect("127.0.0.1", 80), "accepted");
    assert.equal(await connect("127.0.0.1", 443), "accepted");
  },
);

test("TC-49 no high finding in npm audit, Caddy tag is pinned", opts, () => {
  const audit = run("npm", ["audit", "--omit=dev", "--audit-level=high"]);
  const offline = /ENOTFOUND|EAI_AGAIN|ECONNREFUSED|network/i.test(
    audit.stderr,
  );
  if (!offline) assert.equal(audit.status, 0, audit.stdout);
  const proxy = fs.readFileSync(
    path.join(ROOT, "src/proxy/Dockerfile"),
    "utf8",
  );
  const tags = [...proxy.matchAll(/caddy:(\S+)/g)].map((m) => m[1]);
  assert.ok(tags.length > 0);
  for (const tag of tags) assert.match(tag, /^\d+\.\d+\.\d+/, `tag ${tag}`);
});

test("TC-48 the app image has no secret file and runs as node", opts, () => {
  const image = `shoplite-app:${commit()}`;
  const find = run("docker", [
    "run",
    "--rm",
    "--entrypoint",
    "find",
    image,
    "/app",
    "(",
    "-name",
    ".git",
    "-o",
    "-name",
    ".env*",
    "-o",
    "-name",
    "*.db",
    "-o",
    "-name",
    "tests",
    ")",
    "-not",
    "-path",
    "*/node_modules/*",
  ]);
  assert.equal(find.status, 0, find.stderr);
  assert.equal(find.stdout.trim(), "");
  const info = JSON.parse(run("docker", ["image", "inspect", image]).stdout)[0];
  assert.equal(info.Config.User, "node");
  assert.doesNotMatch(
    info.Config.Env.join("\n"),
    /SECRET|PASSWORD|TOKEN|KEY=/i,
  );
});

test(
  "TC-56 the app port is closed and the proxy ports are open",
  opts,
  async (t) => {
    // The test host is the client here. From another host, run it with SHOPLITE_HOST.
    const host = process.env.SHOPLITE_HOST || "127.0.0.1";
    assert.equal(await connect(host, Number(ports.http)), "accepted");
    assert.equal(await connect(host, Number(ports.https)), "accepted");
    assert.equal(await connect(host, 3000), "ECONNREFUSED");
    // Only proxy publishes ports, and only these 2 (TH-17).
    const ps = compose("ps", "--format", "json").stdout.trim().split("\n");
    const published = ps
      .map((line) => JSON.parse(line))
      .flatMap((row) =>
        (row.Publishers || [])
          .filter((p) => p.PublishedPort > 0)
          .map((p) => `${row.Service}:${p.PublishedPort}`),
      );
    assert.deepEqual(
      [...new Set(published)].sort(),
      [`proxy:${ports.http}`, `proxy:${ports.https}`].sort(),
    );
    if (ports.http !== "80" || ports.https !== "443") {
      t.diagnostic(
        `deviation from REQ-08: proxy publishes ${ports.http} and ${ports.https} (plan Q3)`,
      );
    }
  },
);

test(
  "TC-62 the smoke command rejects the certificate of example.org",
  opts,
  () => {
    // Map example.org to this host with a preload file, as TC-29 does for a local server.
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "smoke-map-"));
    const preload = path.join(dir, "map.cjs");
    fs.writeFileSync(
      preload,
      `const dns = require("node:dns");
const real = dns.lookup;
dns.lookup = (host, o, cb) => {
  if (typeof o === "function") { cb = o; o = {}; }
  if (host !== "example.org") return real(host, o, cb);
  return o.all ? cb(null, [{ address: "127.0.0.1", family: 4 }]) : cb(null, "127.0.0.1", 4);
};
`,
    );
    const r = run("node", ["-r", preload, "src/deploy/smoke.js"], {
      env: {
        ...process.env,
        SMOKE_BASE_URL: `https://example.org:${ports.https}`,
      },
      timeout: 60000,
    });
    assert.equal(r.status, 1, r.stdout);
    // The proxy has no certificate for this name, so it can end the handshake
    // with a TLS alert. TC-29 proves that smoke rejects a bad certificate.
    assert.match(
      r.stdout,
      /FAIL health: .*(certificate|self-signed|issuer|tlsv1 alert)/i,
    );
  },
);

test("TC-64 no secret finding, /data belongs to node", opts, () => {
  assert.equal(exec("app", "stat", "-c", "%U", "/data").stdout.trim(), "node");
  // A missing gitleaks or a scan that cannot run is a failure (test spec Q1: A).
  const failures = secretScan({
    run: (cmd, args, extra) =>
      run(cmd, args, {
        env: { ...process.env, SHOPLITE_COMMIT: commit() },
        // The 3 services can keep 90 MB of logs.
        maxBuffer: 256 * 1024 * 1024,
        ...extra,
      }),
    composeArgs,
    images: {
      app: `shoplite-app:${commit()}`,
      proxy: `shoplite-proxy:${commit()}`,
    },
  });
  assert.deepEqual(failures, [], failures.join("\n"));
});

test("TC-65 app and backup cannot reach an outside host", opts, () => {
  const script =
    "const s=require('net').connect({host:process.argv[1],port:443});" +
    "s.setTimeout(4000,()=>process.exit(1));" +
    "s.on('connect',()=>process.exit(0));s.on('error',()=>process.exit(1));";
  for (const service of ["app", "backup"]) {
    for (const host of ["example.org", "1.1.1.1"]) {
      const start = Date.now();
      const r = exec(service, "node", "-e", script, host);
      assert.notEqual(r.status, 0, `${service} reached ${host}`);
      assert.ok(Date.now() - start <= 15000, `${service} ${host} was slow`);
    }
  }
});

// Remote addresses in /proc/net/tcp and tcp6 that are not private or loopback.
function outsideAddresses(table, v6) {
  const found = [];
  for (const line of table.split("\n").slice(1)) {
    const remote = line.trim().split(/\s+/)[2];
    if (!remote) continue;
    const hex = remote.split(":")[0];
    let ip;
    if (!v6) {
      ip = hex
        .match(/../g)
        .reverse()
        .map((h) => parseInt(h, 16));
    } else {
      // Accept the zero address and ::1. Check IPv4-mapped addresses below.
      if (/^0+$/.test(hex) || hex === "00000000000000000000000001000000") {
        continue;
      }
      if (!/^0{16}FFFF0000/i.test(hex)) {
        found.push(hex);
        continue;
      }
      ip = hex
        .slice(24)
        .match(/../g)
        .reverse()
        .map((h) => parseInt(h, 16));
    }
    const [a, b] = ip;
    const ok =
      ip.every((n) => n === 0) ||
      a === 127 ||
      a === 10 ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168);
    if (!ok) found.push(ip.join("."));
  }
  return found;
}

// The TCP tables of one service. ok is true only when both reads pass.
async function sampleService(service) {
  const tables = await Promise.all(
    ["tcp", "tcp6"].map((file) => composeExecCat(service, `/proc/net/${file}`)),
  );
  return {
    ok: tables.every((table) => table !== null),
    addresses: tables.flatMap((table, i) =>
      table === null ? [] : outsideAddresses(table, i === 1),
    ),
  };
}

// Async, so that the smoke run and the other samples continue. null on an error.
function composeExecCat(service, file) {
  return new Promise((resolve) => {
    execFile(
      "docker",
      [...composeArgs, "exec", "-T", service, "cat", file],
      {
        cwd: ROOT,
        env: { ...process.env, SHOPLITE_COMMIT: commit() },
        timeout: 15000,
      },
      (error, stdout) => resolve(error ? null : stdout),
    );
  });
}

test(
  "TC-66 no connection to an outside host during a smoke run",
  opts,
  async () => {
    const smoke = await watchOutbound({
      command: "node",
      args: ["src/deploy/smoke.js"],
      options: { cwd: ROOT, timeout: 60000 },
      services: ["app", "backup", "proxy"],
      sample: sampleService,
    });
    assert.equal(smoke.status, 0, smoke.stdout);
    assert.deepEqual(smoke.failures, [], smoke.failures.join("\n"));
  },
);

test(
  "TC-57 the app starts again after the process is killed",
  opts,
  async () => {
    // Not `docker kill`: Docker then does not start the container again.
    const id = compose("ps", "-q", "app").stdout.trim();
    const inspect = run("docker", ["inspect", "-f", "{{.State.Pid}}", id]);
    const pid = Number(inspect.stdout);
    // PID 0 means "not running". `kill -9 0` would stop the test itself.
    assert.ok(pid > 1, `no host PID for app: ${inspect.stdout}`);
    const kill = run("sudo", ["-n", "kill", "-9", String(pid)]);
    assert.equal(kill.status, 0, `run "sudo -v" first: ${kill.stderr}`);
    const end = Date.now() + 60000;
    let status = 0;
    while (Date.now() < end && status !== 200) {
      await sleep(2000);
      status = await healthStatus();
    }
    assert.equal(status, 200);
  },
);

test("TC-58 a stopped app stays stopped", opts, async () => {
  assert.equal(compose("stop", "app").status, 0);
  await sleep(90000);
  const state = compose("ps", "--all", "--format", "json", "app").stdout;
  assert.match(state, /"State":"exited"/);
});
