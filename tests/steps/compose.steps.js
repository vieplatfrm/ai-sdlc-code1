// Steps for the Compose project (PBI #62, REQ-01, TC-44).
// Docker-gated: the steps are skipped with a message when Docker is not there.
const assert = require("node:assert/strict");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { When, Then } = require("@cucumber/cucumber");

const ROOT = path.join(__dirname, "..", "..");

function hasCompose() {
  const result = spawnSync("docker", ["compose", "version"], {
    encoding: "utf8",
    timeout: 10000,
  });
  return result.status === 0;
}

When("a person runs {string}", function (command) {
  const [program, ...args] = command.split(" ");
  if (program === "docker" && !hasCompose()) {
    this.log("Skipped: Docker Compose is not there.");
    return "skipped";
  }
  // A fixed commit, as deploy.sh sets it. Compose reads the file only.
  const result = spawnSync(program, args, {
    cwd: ROOT,
    encoding: "utf8",
    timeout: 30000,
    env: { ...process.env, SHOPLITE_COMMIT: "abc1234" },
  });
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
