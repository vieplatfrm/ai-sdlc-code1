// Podman-gated tests of src/deploy/deploy.sh (PBI #62, T-06, T-18): TC-45 and TC-46.
// They skip with a message when Podman is not there. TC-46 starts real containers
// and waits for the health check, so it runs only when SHOPLITE_E2E=1 (the demo host).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..", "..");
const hasPodman =
  spawnSync("podman", ["info"], { stdio: "ignore" }).status === 0;
const NO_PODMAN = "Podman is not available: skip the Podman-gated test";
const NO_E2E = "Set SHOPLITE_E2E=1 to run this test";

const git = (cwd, ...args) =>
  spawnSync(
    "git",
    ["-c", "user.name=test", "-c", "user.email=test@example.org", ...args],
    { cwd, encoding: "utf8" },
  );

// A clone of the committed code with one change, committed so the work tree is clean.
function badClone(file, edit) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-clone-"));
  git(os.tmpdir(), "clone", "--quiet", ROOT, dir);
  const target = path.join(dir, file);
  fs.writeFileSync(target, edit(fs.readFileSync(target, "utf8")));
  git(dir, "commit", "--quiet", "-am", "test: break the clone");
  return dir;
}

const running = () =>
  spawnSync(
    "podman",
    ["ps", "-q", "--filter", "label=com.docker.compose.project=shoplite"],
    { encoding: "utf8" },
  ).stdout.trim();

// 2 ports that are free now. Both servers stay open until both ports are known.
async function freePorts() {
  const servers = [net.createServer(), net.createServer()];
  await Promise.all(
    servers.map((s) => new Promise((done) => s.listen(0, done))),
  );
  const ports = servers.map((s) => String(s.address().port));
  await Promise.all(servers.map((s) => new Promise((done) => s.close(done))));
  return ports;
}

test(
  "TC-45 a failed real build exits not 0 and starts no container",
  { skip: !hasPodman && NO_PODMAN },
  (t) => {
    const dir = badClone(
      "src/deploy/app.Dockerfile",
      (t) => `${t}\nRUN false\n`,
    );
    const before = running();
    const r = spawnSync("sh", ["src/deploy/deploy.sh"], {
      cwd: dir,
      encoding: "utf8",
    });
    // A failed pull also fails the build. The output tells the cause.
    t.diagnostic(`${r.stdout}\n${r.stderr}`.trim().slice(-1500));
    assert.notEqual(r.status, 0);
    assert.doesNotMatch(r.stdout, /deployed/);
    assert.equal(running(), before);
  },
);

test(
  "TC-46 an app that is not healthy fails the deploy",
  {
    skip: (!hasPodman && NO_PODMAN) || (!process.env.SHOPLITE_E2E && NO_E2E),
    timeout: 600000,
  },
  async () => {
    const dir = badClone("src/app.js", (t) =>
      t.replace(
        'res.json({ status: "ok" });',
        'res.status(500).json({ status: "down" });',
      ),
    );
    // A podman in front of the real one records the time when `up` starts.
    const bin = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-bin-"));
    const mark = path.join(bin, "up-started");
    const real = spawnSync("sh", ["-c", "command -v podman"], {
      encoding: "utf8",
    }).stdout.trim();
    fs.writeFileSync(
      path.join(bin, "podman"),
      `#!/bin/sh\ncase " $* " in *" up "*) date +%s >"${mark}" ;; esac\nexec "${real}" "$@"\n`,
      { mode: 0o755 },
    );
    // Environment values replace the ports of the host file.
    const [httpPort, httpsPort] = await freePorts();
    const env = {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      HTTP_PORT: httpPort,
      HTTPS_PORT: httpsPort,
    };
    const r = spawnSync("sh", ["src/deploy/deploy.sh"], {
      cwd: dir,
      env,
      encoding: "utf8",
    });
    const end = Date.now() / 1000;
    const emptyConfig = fs.mkdtempSync(path.join(bin, "config-"));
    spawnSync(
      real,
      ["compose", "-p", "shoplite", "-f", "src/deploy/compose.yaml", "down"],
      {
        cwd: dir,
        env: { ...env, DOCKER_CONFIG: emptyConfig, SHOPLITE_COMMIT: "cleanup" },
      },
    );
    const output = `${r.stdout}\n${r.stderr}`;
    assert.notEqual(r.status, 0);
    assert.doesNotMatch(r.stdout, /deployed/);
    assert.ok(fs.existsSync(mark), `up did not start:\n${output}`);
    assert.match(output, /unhealthy/i);
    assert.doesNotMatch(output, /address already in use|port is already/i);
    const seconds = end - Number(fs.readFileSync(mark, "utf8"));
    assert.ok(seconds <= 120, `up failed after ${seconds} s`);
  },
);
