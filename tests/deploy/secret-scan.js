// The secret scan of TC-64 (PBI #62, T-13, T-20, REQ-20). It uses rootless Podman.
// A scan passes only when gitleaks shows that it read data and found nothing.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

// Not 1: gitleaks also exits 1 when it cannot run.
const FINDING = 42;
const FLAGS = ["--no-banner", "--no-color", "--redact", "--exit-code", "42"];

// Upstream files of the app image with known false positives. No other file is left out.
const FALSE_POSITIVES = [
  "node_modules/debug/.coveralls.yml",
  "node_modules/better-sqlite3/deps/sqlite3/sqlite3.c",
  "node_modules/better-sqlite3/deps/sqlite3/sqlite3ext.h",
];

function cannotRun(target, what, r) {
  const detail = r.error?.message || r.stderr || r.signal || "no output";
  return `${target}: scan cannot run: ${what}: ${String(detail).trim()}`;
}

// Returns the failure of one gitleaks result, or null.
function verdict(target, r) {
  const output = `${r.stdout || ""}${r.stderr || ""}`;
  if (!r.error && r.status === FINDING) {
    return `${target}: secret finding\n${output}`;
  }
  // gitleaks exits 0 when git fails and when it reads nothing.
  const bytes = /scanned ~(\d+)/.exec(output);
  if (r.error || r.status !== 0 || /\bERR\b/.test(output) || !(bytes?.[1] > 0))
    return cannotRun(target, "gitleaks", r);
  return null;
}

// The default gitleaks config skips each path with a node_modules folder.
function showModules(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const full = path.join(dir, entry.name);
    showModules(full);
    if (entry.name === "node_modules") fs.renameSync(full, `${full}.scan`);
  }
}

function scanImage(run, target, image, folder) {
  const created = run("podman", ["create", image]);
  if (created.error || created.status !== 0) {
    return cannotRun(target, "podman create", created);
  }
  const id = created.stdout.trim();
  let failure, removed;
  try {
    failure = scanContainer(run, target, id, folder);
  } finally {
    removed = run("podman", ["rm", id]);
  }
  if (!removed.error && removed.status === 0) return failure;
  const left = cannotRun(target, "podman rm", removed);
  return failure ? `${failure}\n${left}` : left;
}

function scanContainer(run, target, id, folder) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "secret-scan-"));
  try {
    const copied = run("podman", ["cp", `${id}:${folder}`, dir]);
    if (copied.error || copied.status !== 0) {
      return cannotRun(target, "podman cp", copied);
    }
    const root = path.join(dir, path.basename(folder));
    for (const file of FALSE_POSITIVES) {
      fs.rmSync(path.join(root, file), { force: true });
    }
    showModules(dir);
    return verdict(target, run("gitleaks", ["dir", dir, ...FLAGS]));
  } catch (e) {
    return cannotRun(target, "image export", { error: e });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

function scanLogs(run, composeArgs) {
  const target = "service logs";
  const logs = run("podman", [...composeArgs, "logs", "--no-color"]);
  if (logs.error || logs.status !== 0 || !logs.stdout.trim()) {
    return cannotRun(target, "podman compose logs", logs);
  }
  const input = logs.stdout + (logs.stderr || "");
  return verdict(target, run("gitleaks", ["stdin", ...FLAGS], { input }));
}

// `run(cmd, args, options)` returns a result as spawnSync does.
// Returns the failures of all 4 targets. An empty list means that the scan passed.
function secretScan({ run, composeArgs, images }) {
  const version = run("gitleaks", ["version"]);
  if (version.error || version.status !== 0) {
    return [cannotRun("all targets", "gitleaks cannot run", version)];
  }
  return [
    verdict("repo history", run("gitleaks", ["git", ".", ...FLAGS])),
    scanLogs(run, composeArgs),
    scanImage(run, "/app of the app image", images.app, "/app"),
    scanImage(run, "/etc/caddy of the proxy image", images.proxy, "/etc/caddy"),
  ].filter(Boolean);
}

module.exports = { secretScan };
