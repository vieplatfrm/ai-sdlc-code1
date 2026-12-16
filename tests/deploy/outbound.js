// The outgoing connection record of TC-66 (PBI #62, REQ-21).
const { spawn } = require("node:child_process");

// Runs the command and samples each service. `sample(service)` resolves to
// { ok, addresses }: ok is true for a complete read, addresses are the remote
// addresses outside the host. Gives { status, stdout, failures }.
async function watchOutbound({
  command,
  args,
  options = {},
  services,
  sample,
  intervalMs = 500,
}) {
  const found = new Set();
  const good = new Map(services.map((service) => [service, 0]));
  const sampleAll = () =>
    Promise.all(
      services.map(async (service) => {
        // A sample that throws is not a good sample.
        const { ok, addresses } = await Promise.resolve()
          .then(() => sample(service))
          .catch(() => ({ ok: false, addresses: [] }));
        if (ok) good.set(service, good.get(service) + 1);
        for (const address of addresses) found.add(`${service}: ${address}`);
      }),
    );

  // Not spawnSync: it blocks the event loop, so no sample runs (F-03).
  const child = spawn(command, args, {
    ...options,
    stdio: ["ignore", "pipe", "inherit"],
  });
  let stdout = "";
  child.stdout.setEncoding("utf8");
  child.stdout.on("data", (chunk) => (stdout += chunk));
  let ended = false;
  const closed = new Promise((resolve) => {
    child.on("error", () => resolve(null));
    child.on("close", resolve);
  }).then((status) => {
    ended = true;
    return status;
  });

  while (!ended) {
    const start = Date.now();
    await sampleAll();
    let timer;
    const wait = Math.max(0, intervalMs - (Date.now() - start));
    await Promise.race([
      closed,
      new Promise((resolve) => (timer = setTimeout(resolve, wait))),
    ]);
    clearTimeout(timer);
  }
  const status = await closed;
  // One more sample: a closed socket is often still in TIME_WAIT.
  await sampleAll();

  const failures = [...found];
  for (const [service, count] of good) {
    if (count === 0) failures.push(`${service}: 0 good samples`);
  }
  return { status, stdout, failures };
}

module.exports = { watchOutbound };
