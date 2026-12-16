// Tests of src/deploy/deploy.sh with a fake podman, systemctl, docker and git
// (PBI #62, T-06, T-18). They run without Podman. Run them with `npm run test:deploy`.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..", "..");
const SCRIPT = path.join(ROOT, "src", "deploy", "deploy.sh");
const FAKES = path.join(__dirname, "fakes");
const SOCKET = "tool=systemctl args=--user start podman.socket";

// Run deploy.sh with the fakes first on PATH. A temp folder is HOME and holds the call log.
// It is also TMPDIR, so a DOCKER_CONFIG folder that stays after the run shows in leftovers.
function deploy({ env = {}, cwd = ROOT, script = SCRIPT, envFile } = {}) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "deploy-test-"));
  if (envFile) {
    const dir = path.join(home, ".config", "shoplite");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "demo.env"), "SITE_ADDRESS=localhost\n");
  }
  const log = path.join(home, "calls.log");
  fs.writeFileSync(log, "");
  const result = spawnSync("sh", [script], {
    cwd,
    encoding: "utf8",
    env: {
      PATH: `${FAKES}:${process.env.PATH}`,
      HOME: home,
      TMPDIR: home,
      FAKE_LOG: log,
      ...env,
    },
  });
  const calls = fs.readFileSync(log, "utf8").split("\n").filter(Boolean);
  const podman = calls.filter((c) => c.startsWith("tool=podman "));
  const leftovers = fs
    .readdirSync(home)
    .filter((name) => ![".config", "calls.log"].includes(name));
  return { ...result, calls, podman, home, leftovers };
}

// The compose verb is the first word after the "-f <file>" pair (and any --env-file pair).
function verbOf(call) {
  const words = call.split("args=")[1].split(/\s+/);
  const at = words.indexOf("-f");
  let i = at + 2;
  if (words[i] === "--env-file") i += 2;
  return words.slice(i);
}

test("TC-02 starts the socket first, then runs build, up and seed", () => {
  const r = deploy();
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(r.calls, [SOCKET, ...r.podman]);
  assert.deepEqual(r.podman.map(verbOf), [
    ["build"],
    ["up", "-d", "--wait", "--wait-timeout", "120"],
    ["exec", "-T", "app", "node", "src/db/seed.js", "--if-empty"],
  ]);
  assert.match(r.stdout, /^deployed abc1234$/m);
});

test("TC-02 each Compose call has the same empty DOCKER_CONFIG, removed after exit", () => {
  // The value of the caller must not reach Podman.
  const r = deploy({ env: { DOCKER_CONFIG: FAKES } });
  assert.equal(r.status, 0, r.stderr);
  const configs = r.podman.map((c) =>
    / DOCKER_CONFIG=(\S*) state=(\S+) /.exec(c),
  );
  assert.equal(configs.length, 3);
  const dir = configs[0][1];
  assert.equal(path.dirname(dir), r.home);
  for (const [, value, state] of configs) {
    assert.equal(value, dir);
    assert.equal(state, "empty");
  }
  assert.ok(!fs.existsSync(dir));
});

test("TC-02 never calls docker", () => {
  const r = deploy();
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!r.calls.some((c) => c.startsWith("tool=docker ")));
});

test("TC-03 a failed systemctl prints the command and makes no podman call", () => {
  const r = deploy({ env: { FAKE_SYSTEMCTL_FAIL: "1" } });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /systemctl --user start podman\.socket/);
  assert.deepEqual(r.calls, [SOCKET]);
  assert.doesNotMatch(r.stdout, /deployed/);
  assert.deepEqual(r.leftovers, []);
});

for (const [verb, expected] of [
  ["build", ["build"]],
  ["up", ["build", "up"]],
  ["exec", ["build", "up", "exec"]],
]) {
  test(`TC-03 a failed ${verb} stops the deploy and removes DOCKER_CONFIG`, () => {
    const r = deploy({ env: { FAKE_PODMAN_FAIL: verb } });
    assert.notEqual(r.status, 0);
    assert.deepEqual(
      r.podman.map((c) => verbOf(c)[0]),
      expected,
    );
    assert.doesNotMatch(r.stdout, /deployed/);
    assert.deepEqual(r.leftovers, []);
  });
}

test("TC-05 changes that are not committed stop the deploy", () => {
  const r = deploy({ env: { FAKE_GIT_STATUS: " M src/app.js\n?? new.txt" } });
  assert.equal(r.status, 1);
  assert.deepEqual(r.calls, []);
  assert.doesNotMatch(r.stdout, /deployed/);
});

test("TC-06 runs from a subfolder of the repo", () => {
  const r = deploy({ cwd: path.join(ROOT, "src", "deploy") });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.podman.length, 3);
  for (const call of r.podman) {
    assert.ok(call.includes(`cwd=${ROOT} `), call);
    assert.ok(call.includes("-f src/deploy/compose.yaml"), call);
  }
});

test("TC-08 up has --wait and --wait-timeout 120, and its failure makes no seed call", () => {
  const r = deploy({ env: { FAKE_PODMAN_FAIL: "up" } });
  assert.notEqual(r.status, 0);
  assert.match(r.podman.at(-1), /up -d --wait --wait-timeout 120$/);
  assert.ok(!r.calls.some((c) => c.includes("seed.js")));
});

test("TC-10 prints the commit and sets SHOPLITE_COMMIT on each podman call", () => {
  const r = deploy();
  assert.match(r.stdout, /^commit abc1234$/m);
  assert.equal(r.podman.length, 3);
  for (const call of r.podman) assert.match(call, / SHOPLITE_COMMIT=abc1234 /);
});

test("TC-15 runs with no demo.env, prints a note, adds no --env-file", () => {
  const r = deploy();
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /demo\.env/);
  assert.equal(r.podman.length, 3);
  for (const call of r.podman) assert.ok(!call.includes("--env-file"), call);
});

test("TC-16 adds --env-file to each podman compose call when demo.env exists", () => {
  const r = deploy({ envFile: true });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.podman.length, 3);
  const file = path.join(r.home, ".config", "shoplite", "demo.env");
  for (const call of r.podman)
    assert.ok(call.includes(`--env-file ${file}`), call);
});

test("all podman calls use the project name shoplite", () => {
  const r = deploy();
  assert.equal(r.podman.length, 3);
  for (const call of r.podman) assert.match(call, /args=compose -p shoplite /);
});
