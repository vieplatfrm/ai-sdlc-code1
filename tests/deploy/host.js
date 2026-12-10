// The values of the host for the end-to-end tests (PBI #62, T-11, F-01).
const fs = require("node:fs");
const path = require("node:path");
const { hostPorts } = require("../../src/deploy/smoke.js");

// composeArgs: the start of each `docker` call, with the host file that
// deploy.sh also uses. ports: the 2 proxy ports, with the smoke command rules.
function hostSetup(env = process.env) {
  const composeArgs = [
    "compose",
    "-p",
    "shoplite",
    "-f",
    "src/deploy/compose.yaml",
  ];
  const file = path.join(env.HOME || "", ".config", "shoplite", "demo.env");
  if (env.HOME && fs.existsSync(file)) composeArgs.push("--env-file", file);
  return { composeArgs, ports: hostPorts(env) };
}

module.exports = { hostSetup };
