// Unit tests of the secret scan of TC-64, with a fake command runner and no Podman.
// TC-78, REQ-20, regression tests for F-02 (PBI #62, T-13, T-20).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { secretScan } = require("./secret-scan");

const TARGETS = [
  "repo history",
  "service logs",
  "/app of the app image",
  "/etc/caddy of the proxy image",
];
const ok = {
  status: 0,
  stdout: "",
  stderr: "INF scanned ~42 bytes (42 bytes)",
};
const finding = { status: 42, stdout: "", stderr: "WRN leaks found: 1" };

// A fake runner. `set` replaces the result of one step: a scan of a target,
// `logs`, or `create <image>`, `cp <image>`, `rm <image>`. `files` adds files
// to an export. `calls` keeps each command line.
function fakeRunner({ set = {}, files = {} } = {}) {
  const scanned = {};
  const calls = [];
  const removed = [];
  const exports_ = {};
  const run = (cmd, args, options = {}) => {
    calls.push([cmd, ...args]);
    if (cmd !== "podman" && cmd !== "gitleaks") {
      return { error: new Error(`unexpected command: ${cmd}`) };
    }
    if (cmd === "podman" && args[0] === "create") {
      return set[`create ${args[1]}`] || { status: 0, stdout: `${args[1]}\n` };
    }
    if (cmd === "podman" && args[0] === "rm") {
      removed.push(args.at(-1));
      return set[`rm ${args.at(-1)}`] || { status: 0 };
    }
    if (cmd === "podman" && args[0] === "cp") {
      const [image, from] = args[1].split(":");
      if (set[`cp ${image}`]) return set[`cp ${image}`];
      exports_[args[2]] = from === "/app" ? TARGETS[2] : TARGETS[3];
      for (const file of files[from] || ["file.txt"]) {
        const full = path.join(args[2], path.basename(from), file);
        fs.mkdirSync(path.dirname(full), { recursive: true });
        fs.writeFileSync(full, "made-up text");
      }
      return { status: 0 };
    }
    if (cmd === "podman") {
      return set.logs || { status: 0, stdout: "app | started\n", stderr: "" };
    }
    if (args[0] === "version") return set.version || { status: 0 };
    let target = { git: TARGETS[0], stdin: TARGETS[1] }[args[0]];
    let list = [];
    if (args[0] === "dir") {
      target = exports_[args[1]];
      list = fs.readdirSync(args[1], { recursive: true });
    }
    scanned[target] = { args, options, list };
    return set[target] || ok;
  };
  return { run, scanned, removed, calls };
}

const scan = (fake) =>
  secretScan({
    run: fake.run,
    composeArgs: ["compose", "-p", "shoplite"],
    images: { app: "app-image", proxy: "proxy-image" },
  });

test("TC-78 0 findings in all 4 targets pass", () => {
  const fake = fakeRunner();
  assert.deepEqual(scan(fake), []);
  assert.deepEqual(Object.keys(fake.scanned), TARGETS);
  assert.deepEqual(fake.removed.sort(), ["app-image", "proxy-image"]);
  for (const dir of [TARGETS[2], TARGETS[3]]) {
    assert.ok(!fs.existsSync(fake.scanned[dir].args[1]), "export is removed");
  }
});

test("TC-78 a missing gitleaks fails (F-02)", () => {
  const error = Object.assign(new Error("spawnSync gitleaks ENOENT"), {
    code: "ENOENT",
  });
  const failures = scan(fakeRunner({ set: { version: { error } } }));
  assert.equal(failures.length, 1);
  assert.match(failures[0], /gitleaks cannot run.*ENOENT/);
});

for (const target of TARGETS) {
  test(`TC-78 1 finding fails and names the target: ${target}`, () => {
    const failures = scan(fakeRunner({ set: { [target]: finding } }));
    assert.equal(failures.length, 1);
    assert.ok(failures[0].startsWith(`${target}: secret finding`), failures[0]);
  });
}

const broken = [
  ["gitleaks exits 1", TARGETS[0], { status: 1, stderr: "FTL bad config" }],
  [
    "git fails and gitleaks exits 0",
    TARGETS[0],
    {
      status: 0,
      stderr: "ERR [git] fatal: not a git repository\nINF scanned ~0 bytes (0)",
    },
  ],
  [
    "0 bytes scanned",
    TARGETS[2],
    { status: 0, stderr: "scanned ~0 bytes (0)" },
  ],
  ["no summary line", TARGETS[3], { status: 0, stderr: "" }],
  ["gitleaks is killed", TARGETS[1], { status: null, signal: "SIGKILL" }],
];
for (const [name, target, result] of broken) {
  test(`TC-78 a scan that cannot run fails: ${name}`, () => {
    const failures = scan(fakeRunner({ set: { [target]: result } }));
    assert.equal(failures.length, 1);
    assert.ok(
      failures[0].startsWith(`${target}: scan cannot run`),
      failures[0],
    );
  });
}

const noInput = [
  ["compose logs fails", "logs", TARGETS[1]],
  ["app image create fails", "create app-image", TARGETS[2]],
  ["app image export fails", "cp app-image", TARGETS[2]],
  ["proxy image create fails", "create proxy-image", TARGETS[3]],
  ["proxy image export fails", "cp proxy-image", TARGETS[3]],
  ["app container remove fails", "rm app-image", TARGETS[2]],
  ["proxy container remove fails", "rm proxy-image", TARGETS[3]],
];
for (const [name, step, target] of noInput) {
  test(`TC-78 a scan input that cannot be read fails: ${name}`, () => {
    const result = { status: 1, stdout: "", stderr: "engine error" };
    const failures = scan(fakeRunner({ set: { [step]: result } }));
    assert.equal(failures.length, 1);
    assert.ok(
      failures[0].startsWith(`${target}: scan cannot run`),
      failures[0],
    );
  });
}

test("TC-78 each engine call uses podman and no call uses docker", () => {
  const fake = fakeRunner();
  scan(fake);
  assert.ok(!fake.calls.some(([cmd]) => cmd === "docker"));
  assert.deepEqual(
    fake.calls
      .filter(([cmd]) => cmd === "podman")
      .map((call) => call.slice(0, 2).join(" ")),
    [
      "podman compose",
      ...["create", "cp", "rm", "create", "cp", "rm"].map((c) => `podman ${c}`),
    ],
  );
});

test("TC-78 a finding stays in the report when podman rm also fails", () => {
  const set = {
    [TARGETS[2]]: finding,
    "rm app-image": { status: 1, stderr: "engine error" },
  };
  const failures = scan(fakeRunner({ set }));
  assert.equal(failures.length, 1);
  assert.match(failures[0], /^\/app of the app image: secret finding/);
  assert.match(failures[0], /scan cannot run: podman rm: engine error/);
});

test("TC-78 compose logs with no output fails", () => {
  const logs = { status: 0, stdout: "", stderr: "a Compose warning" };
  const failures = scan(fakeRunner({ set: { logs } }));
  assert.equal(failures.length, 1);
  assert.match(failures[0], /^service logs: scan cannot run/);
});

test("TC-78 node_modules is scanned, without the 3 known upstream files", () => {
  // The default gitleaks config skips each path with a node_modules folder.
  const sqlite = "better-sqlite3/deps/sqlite3";
  const fake = fakeRunner({
    files: {
      "/app": [
        "node_modules/express/index.js",
        "node_modules/a/node_modules/b/index.js",
        "node_modules/debug/.coveralls.yml",
        `node_modules/${sqlite}/sqlite3.c`,
        `node_modules/${sqlite}/sqlite3ext.h`,
      ],
    },
  });
  assert.deepEqual(scan(fake), []);
  const list = fake.scanned[TARGETS[2]].list;
  assert.ok(list.includes("app/node_modules.scan/express/index.js"));
  assert.ok(
    list.includes("app/node_modules.scan/a/node_modules.scan/b/index.js"),
  );
  assert.ok(!list.some((f) => /(^|\/)node_modules(\/|$)/.test(f)));
  assert.ok(!list.some((f) => /coveralls|sqlite3\.c$|sqlite3ext\.h$/.test(f)));
});
