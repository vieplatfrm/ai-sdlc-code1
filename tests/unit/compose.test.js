// Static checks of src/deploy/compose.yaml (PBI #62, T-05). They run without Docker.
// TC-44 (`docker compose config --services`) is in tests/features/deploy/compose.feature.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const { spawn } = require("node:child_process");
const YAML = require("yaml");

const FILE = path.join(__dirname, "..", "..", "src", "deploy", "compose.yaml");

function compose() {
  return YAML.parse(fs.readFileSync(FILE, "utf8"));
}

const SERVICES = ["proxy", "app", "backup"];

// Compose accepts a list of "KEY=value" or a map. Give a map.
function environment(service) {
  const env = service.environment || {};
  if (!Array.isArray(env)) return env;
  return Object.fromEntries(
    env.map((pair) => {
      const at = pair.indexOf("=");
      return [pair.slice(0, at), pair.slice(at + 1)];
    }),
  );
}

// Compose accepts a list or a map of networks. Give the names, sorted.
function networks(service) {
  const value = service.networks || [];
  return (Array.isArray(value) ? value : Object.keys(value)).slice().sort();
}

test("TC-01 REQ-01: project shoplite with exactly proxy, app and backup", () => {
  const file = compose();
  assert.equal(file.name, "shoplite");
  assert.deepEqual(Object.keys(file.services).sort(), [...SERVICES].sort());
});

test("TC-09 REQ-10: app health check fetches /health with the plan timings", () => {
  const check = compose().services.app.healthcheck;
  assert.ok(check, "app has a health check");
  const command = [].concat(check.test).join(" ");
  assert.match(command, /^CMD node -e /);
  assert.match(
    command,
    /\.get\(\{socketPath:'\/run\/shoplite\/app\.sock',path:'\/health'\}/,
  );
  assert.equal(check.interval, "5s");
  assert.equal(check.timeout, "1s");
  assert.equal(check.retries, 3);
  assert.equal(check.start_period, "10s");
});

// Podman rule 2: a health check argument with a space does not reach node whole.
test("TC-09 REQ-04 REQ-10: no health check argument contains whitespace", () => {
  for (const item of [].concat(compose().services.app.healthcheck.test)) {
    assert.doesNotMatch(item, /\s/, item);
  }
});

// Runs the real script. Only the socket path changes, to the socket of a local server.
for (const [status, code] of [
  [200, 0],
  [500, 1],
]) {
  test(`TC-09 REQ-04 REQ-10: the health check script exits ${code} on ${status}`, async (t) => {
    const paths = [];
    const server = http.createServer((req, res) => {
      paths.push(req.url);
      res.writeHead(status, { connection: "close" }).end();
    });
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shoplite-health-"));
    const socket = path.join(dir, "app.sock");
    t.after(() => {
      server.close();
      fs.rmSync(dir, { recursive: true, force: true });
    });
    await new Promise((resolve) => server.listen(socket, resolve));
    const script = compose()
      .services.app.healthcheck.test.at(-1)
      .replace("/run/shoplite/app.sock", socket);
    const exit = await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, ["-e", script], {
        stdio: "ignore",
        timeout: 10000,
      });
      child.on("error", reject);
      child.on("exit", resolve);
    });
    assert.equal(exit, code);
    // The exit code comes from the answer, not from a script or network error.
    assert.deepEqual(paths, ["/health"]);
  });
}

test("TC-11 REQ-05: images carry the commit tag", () => {
  const { services } = compose();
  assert.equal(services.app.image, "shoplite-app:${SHOPLITE_COMMIT}");
  assert.equal(services.backup.image, "shoplite-app:${SHOPLITE_COMMIT}");
  assert.equal(services.proxy.image, "shoplite-proxy:${SHOPLITE_COMMIT}");
});

test("TC-11 REQ-05: the builds pass the commit to the image label", () => {
  const { services } = compose();
  assert.equal(services.app.build.context, "../..");
  assert.equal(services.app.build.dockerfile, "src/deploy/app.Dockerfile");
  assert.equal(services.app.build.args.SHOPLITE_COMMIT, "${SHOPLITE_COMMIT}");
  assert.equal(services.proxy.build.context, "../proxy");
  assert.equal(
    services.proxy.build.labels["org.opencontainers.image.revision"],
    "${SHOPLITE_COMMIT}",
  );
  // backup uses the image that app builds. It must not pull or build another one.
  assert.equal(services.backup.build, undefined);
  assert.equal(services.backup.pull_policy, "never");
});

test("TC-14 REQ-06: named volume data at /data in app and backup", () => {
  const file = compose();
  assert.ok("data" in file.volumes, "data is a named volume");
  for (const name of ["app", "backup"]) {
    const service = file.services[name];
    assert.ok(service.volumes.includes("data:/data"), `${name} mounts data`);
    assert.equal(environment(service).DB_PATH, "/data/catalog.db");
  }
  assert.ok(!file.services.proxy.volumes.some((v) => v.startsWith("data:")));
});

test("REQ-18: backup writes to the named volume backups", () => {
  const file = compose();
  const backup = file.services.backup;
  assert.ok("backups" in file.volumes);
  assert.ok(backup.volumes.includes("backups:/backups"));
  assert.equal(environment(backup).BACKUP_DIR, "/backups");
  assert.deepEqual([].concat(backup.command), ["node", "src/deploy/backup.js"]);
  assert.ok(!file.services.app.volumes.some((v) => v.startsWith("backups:")));
});

test("proxy: site address from the host, caddy_data volume", () => {
  const file = compose();
  const proxy = file.services.proxy;
  const env = environment(proxy);
  assert.equal(env.APP_UPSTREAM, undefined);
  assert.equal(env.SITE_ADDRESS, "${SITE_ADDRESS:-localhost}");
  assert.ok("caddy_data" in file.volumes);
  assert.ok(proxy.volumes.includes("caddy_data:/data"));
});

// The Compose rule for ${NAME:-default}: use the default when unset or empty.
const published = (vars) =>
  compose().services.proxy.ports.map((port) =>
    port.replace(
      /\$\{(\w+):-([^}]*)\}/g,
      (_, name, fallback) => vars[name] || fallback,
    ),
  );

test("TC-17 REQ-08: only proxy publishes ports, 8080 and 8443 by default (TH-17)", () => {
  const { services } = compose();
  assert.deepEqual(published({}), ["8080:80", "8443:8443"]);
  for (const name of ["app", "backup"]) {
    assert.equal(services[name].ports, undefined, `${name} has no ports`);
    assert.equal(services[name].expose, undefined, `${name} has no expose`);
  }
  for (const name of SERVICES) {
    assert.notEqual(services[name].network_mode, "host", `${name} network`);
  }
});

// F-01: the demo host can move the 2 ports when another service holds them.
for (const [vars, expected] of [
  [{ HTTP_PORT: "9080", HTTPS_PORT: "9443" }, ["9080:80", "9443:9443"]],
  [{ HTTP_PORT: "9080" }, ["9080:80", "8443:8443"]],
  [{ HTTPS_PORT: "9443" }, ["8080:80", "9443:9443"]],
  [{ HTTP_PORT: "", HTTPS_PORT: "" }, ["8080:80", "8443:8443"]],
]) {
  test(`TC-67 REQ-08: published ports follow ${JSON.stringify(vars)}`, () => {
    assert.deepEqual(published(vars), expected);
  });
}

test("TC-68 REQ-08: proxy gets the public HTTPS port under its own name", () => {
  const values = environment(compose().services.proxy);
  assert.equal(values.PUBLIC_HTTPS_PORT, "${HTTPS_PORT:-8443}");
  // The Caddyfile uses these 2 names for the ports inside the container.
  assert.equal(values.HTTPS_PORT, undefined);
  assert.equal(values.HTTP_PORT, undefined);
});

test("TC-18 REQ-09: restart unless-stopped on all 3 services", () => {
  const { services } = compose();
  for (const name of SERVICES) {
    assert.equal(services[name].restart, "unless-stopped", name);
  }
});

test("TC-41 REQ-19: log rotation json-file 10m x 3 on all 3 services (TH-21)", () => {
  const { services } = compose();
  for (const name of SERVICES) {
    const logging = services[name].logging;
    assert.ok(logging, `${name} has logging`);
    assert.equal(logging.driver, "json-file", name);
    assert.equal(logging.options["max-size"], "10m", name);
    assert.equal(String(logging.options["max-file"]), "3", name);
  }
});

test("TC-43 REQ-21: app and backup only on the internal network backend", () => {
  const file = compose();
  assert.equal(file.networks.backend.internal, true);
  assert.deepEqual(networks(file.services.app), ["backend"]);
  assert.deepEqual(networks(file.services.backup), ["backend"]);
  assert.deepEqual(Object.keys(file.networks), ["backend"]);
});

test("TC-43 REQ-08: proxy keeps the client address, on no Compose network (ADR-05)", () => {
  const { proxy, app, backup } = compose().services;
  assert.equal(
    proxy.network_mode,
    "slirp4netns:port_handler=slirp4netns,allow_host_loopback=false",
  );
  assert.equal(proxy.networks, undefined);
  assert.equal(app.network_mode, undefined);
  assert.equal(backup.network_mode, undefined);
});

test("TC-43 REQ-21: only app and proxy mount the socket volume run (ADR-05)", () => {
  const file = compose();
  assert.ok("run" in file.volumes, "run is a named volume");
  const mounts = (name) =>
    file.services[name].volumes.filter((v) => v.startsWith("run:"));
  assert.deepEqual(mounts("app"), ["run:/run/shoplite"]);
  assert.deepEqual(mounts("proxy"), ["run:/run/shoplite"]);
  assert.deepEqual(mounts("backup"), []);
  assert.equal(
    environment(file.services.app).APP_SOCKET,
    "/run/shoplite/app.sock",
  );
});

test("REQ-20: no secret value in the environment of any service", () => {
  const { services } = compose();
  const secret = /SECRET|TOKEN|PASSWORD|PASSWD|API_?KEY|PRIVATE|CREDENTIAL/i;
  for (const name of SERVICES) {
    for (const key of Object.keys(environment(services[name]))) {
      assert.doesNotMatch(key, secret, `${name}.${key}`);
    }
  }
});
