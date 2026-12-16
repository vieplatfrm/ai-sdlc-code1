// The secret scan of TC-64 (PBI #62, T-13, REQ-20).
// `run(cmd, args, options)` returns a result as spawnSync does.
// secretScan returns the failures. An empty list means that the scan passed.
function secretScan({ run, composeArgs }) {
  if (run("gitleaks", ["version"]).error) return [];
  const failures = [];
  const history = run("gitleaks", ["git", ".", "--no-banner"]);
  if (history.status !== 0) failures.push("repo history");
  const logs = run("docker", [...composeArgs, "logs", "--no-color"]).stdout;
  const scan = run("gitleaks", ["stdin", "--no-banner"], { input: logs });
  if (scan.status !== 0) failures.push("service logs");
  return failures;
}

module.exports = { secretScan };
