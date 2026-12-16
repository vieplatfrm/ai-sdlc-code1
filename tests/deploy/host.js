// The values of the host for the end-to-end tests (PBI #62, T-11, T-19, F-01).
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { hostPorts } = require("../../src/deploy/smoke.js");

// engine and env: the program and the environment of each engine call. As in
// deploy.sh, DOCKER_CONFIG is a new empty folder. cleanup removes it.
// composeArgs: the start of each Compose call, with the host file that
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
  const config = fs.mkdtempSync(path.join(os.tmpdir(), "e2e-docker-config-"));
  return {
    engine: "podman",
    env: { ...env, DOCKER_CONFIG: config },
    composeArgs,
    ports: hostPorts(env),
    cleanup: () => fs.rmSync(config, { recursive: true, force: true }),
  };
}

// The host ports in the output of `podman port <container>`, each one time.
// One line is `8443/tcp -> 0.0.0.0:8443`.
function publishedPorts(text) {
  const ports = new Set();
  for (const line of text.split("\n").filter((l) => l.trim())) {
    const match = /^\d+\/\w+ -> .*:(\d+)$/.exec(line.trim());
    if (!match) throw new Error(`cannot read the podman port line: ${line}`);
    ports.add(match[1]);
  }
  return [...ports].sort();
}

// The log size of `podman inspect` in bytes. Infinity when there is no limit.
function sizeBytes(text) {
  const match = /^(\d+(?:\.\d+)?)\s*(?:([kmg])(i?))?b?$/i.exec(text || "");
  if (!match || Number(match[1]) === 0) return Infinity;
  const power = match[2] ? "kmg".indexOf(match[2].toLowerCase()) + 1 : 0;
  return Number(match[1]) * (match[3] ? 1024 : 1000) ** power;
}

module.exports = { hostSetup, publishedPorts, sizeBytes };
