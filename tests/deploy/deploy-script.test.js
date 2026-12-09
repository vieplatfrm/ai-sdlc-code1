// Tests of src/deploy/deploy.sh with a fake docker and a fake git (PBI #62, T-06).
// They run without Docker. Run them with `npm run test:deploy`.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..", "..");
const SCRIPT = path.join(ROOT, "src", "deploy", "deploy.sh");
const FAKES = path.join(__dirname, "fakes");

// Run deploy.sh with the fakes first on PATH. A temp folder is HOME and holds the call log.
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
      FAKE_LOG: log,
      ...env,
    },
  });
  const calls = fs.readFileSync(log, "utf8").split("\n").filter(Boolean);
  return { ...result, calls, home };
}

const verbs = (calls) =>
  calls.map((c) => c.split("args=")[1]).map((a) => a.split(/\s+/));

// The compose verb is the first word after the "-f <file>" pair (and any --env-file pair).
function verbOf(call) {
  const words = call.split("args=")[1].split(/\s+/);
  const at = words.indexOf("-f");
  let i = at + 2;
  if (words[i] === "--env-file") i += 2;
  return words.slice(i);
}

test("TC-02 runs build, up and seed in order, then prints deployed", () => {
  const r = deploy();
  assert.equal(r.status, 0, r.stderr);
  const steps = r.calls.map(verbOf);
  assert.deepEqual(
    steps.map((s) => s[0]),
    ["build", "up", "exec"],
  );
  assert.deepEqual(steps[1].slice(0, 2), ["up", "-d"]);
  assert.ok(steps[1].includes("--wait"));
  assert.deepEqual(steps[2], [
    "exec",
    "-T",
    "app",
    "node",
    "src/db/seed.js",
    "--if-empty",
  ]);
  assert.match(r.stdout, /^deployed abc1234$/m);
  assert.equal(verbs(r.calls).length, 3);
});

test("TC-03 a failed build starts no service", () => {
  const r = deploy({ env: { FAKE_DOCKER_FAIL: "build" } });
  assert.notEqual(r.status, 0);
  assert.ok(!r.calls.some((c) => verbOf(c)[0] === "up"));
  assert.doesNotMatch(r.stdout, /deployed/);
});

test("TC-04 a failed up and a failed seed stop the deploy", () => {
  const up = deploy({ env: { FAKE_DOCKER_FAIL: "up" } });
  assert.notEqual(up.status, 0);
  assert.ok(!up.calls.some((c) => verbOf(c)[0] === "exec"));
  assert.doesNotMatch(up.stdout, /deployed/);

  const seed = deploy({ env: { FAKE_DOCKER_FAIL: "exec" } });
  assert.notEqual(seed.status, 0);
  assert.equal(seed.calls.length, 3);
  assert.doesNotMatch(seed.stdout, /deployed/);
});

test("TC-05 changes that are not committed stop the deploy", () => {
  const r = deploy({ env: { FAKE_GIT_STATUS: " M src/app.js\n?? new.txt" } });
  assert.equal(r.status, 1);
  assert.equal(r.calls.length, 0);
  assert.doesNotMatch(r.stdout, /deployed/);
});

test("TC-06 runs from a subfolder of the repo", () => {
  const r = deploy({ cwd: path.join(ROOT, "src", "deploy") });
  assert.equal(r.status, 0, r.stderr);
  for (const call of r.calls) {
    assert.ok(call.includes(`cwd=${ROOT}`), call);
    assert.ok(call.includes("-f src/deploy/compose.yaml"), call);
  }
});

test("TC-07 up has --wait and --wait-timeout 120", () => {
  const r = deploy();
  const up = r.calls.find((c) => verbOf(c)[0] === "up");
  assert.match(up, /--wait --wait-timeout 120/);
});

test("TC-08 a failed up (timeout) makes no seed call", () => {
  const r = deploy({ env: { FAKE_DOCKER_FAIL: "up" } });
  assert.notEqual(r.status, 0);
  assert.ok(!r.calls.some((c) => c.includes("seed.js")));
});

test("TC-10 prints the commit and sets SHOPLITE_COMMIT on each call", () => {
  const r = deploy();
  assert.match(r.stdout, /^commit abc1234$/m);
  assert.ok(r.calls.length > 0);
  for (const call of r.calls)
    assert.ok(call.startsWith("SHOPLITE_COMMIT=abc1234 "));
});

test("TC-15 runs with no demo.env, prints a note, adds no --env-file", () => {
  const r = deploy();
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /demo\.env/);
  for (const call of r.calls) assert.ok(!call.includes("--env-file"), call);
});

test("TC-16 adds --env-file to each docker compose call when demo.env exists", () => {
  const r = deploy({ envFile: true });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.calls.length, 3);
  const file = path.join(r.home, ".config", "shoplite", "demo.env");
  for (const call of r.calls)
    assert.ok(call.includes(`--env-file ${file}`), call);
});

test("all calls use the project name shoplite", () => {
  const r = deploy();
  for (const call of r.calls) assert.match(call, /args=compose -p shoplite /);
});
