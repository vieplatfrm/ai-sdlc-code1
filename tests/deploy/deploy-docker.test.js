// Docker-gated tests of src/deploy/deploy.sh (PBI #62, T-06): TC-45 and TC-46.
// They skip with a message when Docker is not there. TC-46 waits up to 120 s,
// so it runs only when SHOPLITE_E2E=1 (the demo host).
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const ROOT = path.join(__dirname, "..", "..");
const hasDocker =
  spawnSync("docker", ["info"], { stdio: "ignore" }).status === 0;
const NO_DOCKER = "Docker is not available: skip the Docker-gated test";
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
    "docker",
    ["ps", "-q", "--filter", "label=com.docker.compose.project=shoplite"],
    { encoding: "utf8" },
  ).stdout.trim();

test(
  "TC-45 a failed real build exits not 0 and starts no container",
  { skip: !hasDocker && NO_DOCKER },
  () => {
    const dir = badClone(
      "src/deploy/app.Dockerfile",
      (t) => `${t}\nRUN false\n`,
    );
    const before = running();
    const r = spawnSync("sh", ["src/deploy/deploy.sh"], {
      cwd: dir,
      encoding: "utf8",
    });
    assert.notEqual(r.status, 0);
    assert.doesNotMatch(r.stdout, /deployed/);
    assert.equal(running(), before);
  },
);

test(
  "TC-46 an app that is not healthy fails the deploy",
  {
    skip: (!hasDocker && NO_DOCKER) || (!process.env.SHOPLITE_E2E && NO_E2E),
    timeout: 600000,
  },
  () => {
    const dir = badClone("src/app.js", (t) =>
      t.replace(
        'res.json({ status: "ok" });',
        'res.status(500).json({ status: "down" });',
      ),
    );
    const start = Date.now();
    const r = spawnSync("sh", ["src/deploy/deploy.sh"], {
      cwd: dir,
      encoding: "utf8",
    });
    const seconds = (Date.now() - start) / 1000;
    spawnSync("docker", ["compose", "-p", "shoplite", "down"], { cwd: dir });
    assert.notEqual(r.status, 0);
    assert.doesNotMatch(r.stdout, /deployed/);
    // Build time is in this value. The wait itself ends at 120 s (REQ-04).
    assert.ok(seconds < 600, `deploy took ${seconds} s`);
  },
);
