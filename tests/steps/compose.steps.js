// Steps for the Compose project (PBI #62, REQ-01, TC-44).
// Podman-gated: the steps are skipped with a message when Podman is not there.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { When, Then } = require("@cucumber/cucumber");

const ROOT = path.join(__dirname, "..", "..");

function hasCompose() {
  const result = spawnSync("podman", ["compose", "version"], {
    encoding: "utf8",
    timeout: 10000,
  });
  return result.status === 0;
}

When("a person runs {string}", function (command) {
  const [program, ...args] = command.split(" ");
  if (program === "podman" && !hasCompose()) {
    const message = "Skipped: Podman Compose is not there.";
    // The progress formatter does not print this.log. Print the message too.
    console.warn(message);
    this.log(message);
    return "skipped";
  }
  // As in deploy.sh: the Compose provider gets a new empty DOCKER_CONFIG.
  const config = fs.mkdtempSync(path.join(os.tmpdir(), "compose-steps-"));
  // A fixed commit, as deploy.sh sets it. Compose reads the file only.
  let result;
  try {
    result = spawnSync(program, args, {
      cwd: ROOT,
      encoding: "utf8",
      timeout: 30000,
      env: {
        ...process.env,
        SHOPLITE_COMMIT: "abc1234",
        DOCKER_CONFIG: config,
      },
    });
  } finally {
    fs.rmSync(config, { recursive: true, force: true });
  }
  assert.equal(result.status, 0, result.stderr);
  this.composeOutput = result.stdout;
});

Then(
  "the output lists exactly {string}, {string} and {string}",
  function (first, second, third) {
    const services = this.composeOutput.trim().split(/\r?\n/).sort();
    assert.deepEqual(services, [first, second, third].sort());
  },
);
