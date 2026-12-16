// End-to-end tests of the deploy on rootless Podman (PBI #62, T-08, T-11, T-19).
// REQ-02 (TC-48, TC-49, TC-52, TC-75), REQ-08 (TC-56, TC-81), REQ-09 (TC-57, TC-58),
// REQ-15 (TC-62), REQ-19 (TC-82), REQ-20 (TC-64), REQ-21 (TC-65, TC-66).
// They deploy the committed code to the host, so they run only when SHOPLITE_E2E=1.
// Run them as the deploy user, with no sudo. They need Podman and free proxy ports:
// 8080 and 8443, or the values of HTTP_PORT and HTTPS_PORT.
// They skip with a message when Podman is not there.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { execFile, spawnSync } = require("node:child_process");
const { get } = require("../../src/deploy/smoke.js");
const { hostSetup, publishedPorts, sizeBytes } = require("./host");
const { secretScan } = require("./secret-scan");
const { watchOutbound } = require("./outbound");

const ROOT = path.join(__dirname, "..", "..");
const host = hostSetup();
const { engine, composeArgs, ports } = host;
process.on("exit", host.cleanup);
const hasPodman = spawnSync(engine, ["info"], { stdio: "ignore" }).status === 0;
const skip = !hasPodman
  ? "Podman is not available: skip the end-to-end test"
  : !process.env.SHOPLITE_E2E
    ? "Set SHOPLITE_E2E=1 to run this test"
    : false;
const opts = { skip, timeout: 900000 };

const run = (cmd, args, extra = {}) =>
  spawnSync(cmd, args, { cwd: ROOT, encoding: "utf8", ...extra });
const commit = () => run("git", ["rev-parse", "--short", "HEAD"]).stdout.trim();
const podman = (...args) => run(engine, args, { env: host.env });
const compose = (...args) =>
  run(engine, [...composeArgs, ...args], {
    env: { ...host.env, SHOPLITE_COMMIT: commit() },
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

// 2 ports that are free now, from 1024 up, and not the default proxy ports.
async function freePorts() {
  for (;;) {
    const servers = [net.createServer(), net.createServer()];
    await Promise.all(
      servers.map((s) => new Promise((done) => s.listen(0, done))),
    );
    const free = servers.map((s) => String(s.address().port));
    await Promise.all(servers.map((s) => new Promise((done) => s.close(done))));
    if (free.every((p) => p >= 1024 && p !== "8080" && p !== "8443")) {
      return free;
    }
  }
}

// An environment with a temporary HOME. Its host file sets the 2 proxy ports.
// Podman finds its storage and its config from HOME, so the XDG values keep them.
function movedEnv(t, http, https) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "e2e-home-"));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const dir = path.join(home, ".config", "shoplite");
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, "demo.env"),
    `HTTP_PORT=${http}\nHTTPS_PORT=${https}\n`,
  );
  const real = os.homedir();
  const env = {
    ...process.env,
    HOME: home,
    XDG_CONFIG_HOME: process.env.XDG_CONFIG_HOME || path.join(real, ".config"),
    XDG_DATA_HOME:
      process.env.XDG_DATA_HOME || path.join(real, ".local", "share"),
  };
  // A value in the environment would replace the value in the host file.
  delete env.HTTP_PORT;
  delete env.HTTPS_PORT;
  delete env.SMOKE_BASE_URL;
  return env;
}

const deployWith = (env) =>
  run("sh", ["src/deploy/deploy.sh"], { env, timeout: 600000 });

// Put the project back on the ports of this host, for the tests that follow.
function redeploy() {
  const r = deployWith(process.env);
  assert.equal(r.status, 0, `the deploy on the host ports failed: ${r.stderr}`);
}

// The IDs of the running containers of the project.
function containers(...filters) {
  const r = podman(
    "ps",
    "-q",
    "--filter",
    "label=com.docker.compose.project=shoplite",
    ...filters.flatMap((f) => ["--filter", f]),
  );
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.split("\n").filter(Boolean);
}
const serviceContainers = (service) =>
  containers(`label=com.docker.compose.service=${service}`);

// The host ports that the containers publish, as `podman port` reports them.
function portsOf(ids) {
  return ids.flatMap((id) => {
    const r = podman("port", id);
    assert.equal(r.status, 0, r.stderr);
    return publishedPorts(r.stdout);
  });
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
  "TC-75 moved ports: deploy and smoke pass on 2 free ports (F-01)",
  { ...opts, timeout: 1500000 },
  async (t) => {
    const moved = await freePorts();
    const env = movedEnv(t, ...moved);
    try {
      const r = deployWith(env);
      assert.equal(r.status, 0, r.stderr);
      assert.equal(containers().length, 3);
      assert.deepEqual(portsOf(serviceContainers("proxy")), moved.sort());
      // The smoke command must find the ports in the host file by itself.
      const smoke = run("node", ["src/deploy/smoke.js"], {
        env,
        timeout: 60000,
      });
      assert.equal(smoke.status, 0, smoke.stdout);
      assert.equal(smoke.stdout.match(/^PASS /gm).length, 5);
    } finally {
      redeploy();
    }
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
  const find = podman(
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
  );
  assert.equal(find.status, 0, find.stderr);
  assert.equal(find.stdout.trim(), "");
  const info = JSON.parse(podman("image", "inspect", image).stdout)[0];
  assert.equal(info.Config.User, "node");
  const uid = podman("run", "--rm", "--entrypoint", "id", image, "-u");
  assert.match(uid.stdout.trim(), /^[1-9]\d*$/, uid.stderr);
  assert.doesNotMatch(
    info.Config.Env.join("\n"),
    /SECRET|PASSWORD|TOKEN|KEY=/i,
  );
});

test(
  "TC-56 the app port is closed and the proxy ports are open",
  opts,
  async () => {
    // Part 1: the demo host is the client here. Part 2 runs from another host:
    // tests/deploy/remote-ports.js (T-15).
    const address = process.env.SHOPLITE_HOST || "127.0.0.1";
    assert.equal(await connect(address, Number(ports.http)), "accepted");
    assert.equal(await connect(address, Number(ports.https)), "accepted");
    assert.equal(await connect(address, 3000), "ECONNREFUSED");
    // Only proxy publishes ports, and only these 2 (TH-17). Read them with
    // `podman port`, from each container of the project.
    const proxy = serviceContainers("proxy");
    assert.equal(proxy.length, 1);
    assert.deepEqual(portsOf(proxy), [ports.http, ports.https].sort());
    const others = containers().filter((id) => !proxy.includes(id));
    assert.equal(others.length, 2);
    assert.deepEqual(portsOf(others), []);
  },
);

const unprivilegedStart = () =>
  Number(
    fs.readFileSync("/proc/sys/net/ipv4/ip_unprivileged_port_start", "utf8"),
  );

test(
  "TC-81 a proxy port below 1024 fails the deploy",
  { ...opts, timeout: 2400000 },
  async (t) => {
    if (unprivilegedStart() <= 443) {
      return t.skip("The host lets a user publish port 80 or 443");
    }
    const [freeHttp, freeHttps] = await freePorts();
    try {
      for (const [http, https, low] of [
        ["80", freeHttps, "80"],
        [freeHttp, "443", "443"],
      ]) {
        const r = deployWith(movedEnv(t, http, https));
        const output = `${r.stdout}\n${r.stderr}`;
        assert.notEqual(r.status, 0, `port ${low}`);
        assert.doesNotMatch(r.stdout, /deployed/);
        // rootlessport names the port. slirp4netns, the port handler of proxy
        // since T-22, says only that the port forward failed.
        assert.match(
          output,
          new RegExp(
            `cannot expose privileged port ${low}\\b|slirp_add_hostfwd failed`,
          ),
        );
      }
    } finally {
      redeploy();
    }
  },
);

test("TC-82 each service has a log size limit of 10 MB or less", opts, (t) => {
  for (const service of ["app", "backup", "proxy"]) {
    const [id] = serviceContainers(service);
    assert.ok(id, `${service} does not run`);
    const r = podman("inspect", "-f", "{{json .HostConfig.LogConfig}}", id);
    assert.equal(r.status, 0, r.stderr);
    const log = JSON.parse(r.stdout);
    const maxFile = log.Config?.["max-file"];
    t.diagnostic(
      `${service}: driver ${log.Type}, size ${log.Size}, max-file 3 ${maxFile === "3" ? "applies" : "is not reported"}`,
    );
    // Test spec Q2, default A: only the size limit is required.
    assert.ok(
      sizeBytes(log.Size) <= 10 * 1024 * 1024,
      `${service}: ${r.stdout}`,
    );
  }
});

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
        env: { ...host.env, SHOPLITE_COMMIT: commit() },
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
      engine,
      [...composeArgs, "exec", "-T", service, "cat", file],
      {
        cwd: ROOT,
        env: { ...host.env, SHOPLITE_COMMIT: commit() },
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
    // Not `podman kill`: Podman treats it as a stop by a person.
    const [id] = serviceContainers("app");
    assert.ok(id, "app does not run");
    const inspect = podman("inspect", "-f", "{{.State.Pid}}", id);
    const pid = Number(inspect.stdout);
    // PID 0 means "not running". `kill -9 0` would stop the test itself.
    assert.ok(pid > 1, `no host PID for app: ${inspect.stdout}`);
    // The process belongs to the user namespace of rootless Podman. No sudo.
    const kill = podman("unshare", "kill", "-9", String(pid));
    assert.equal(kill.status, 0, kill.stderr);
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
