// The outgoing connection record of TC-66 (PBI #62, REQ-21).
const { spawnSync } = require("node:child_process");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
  const failures = [];
  let running = true;
  const sampler = (async () => {
    while (running) {
      for (const service of services) {
        const { addresses } = await sample(service);
        for (const address of addresses)
          failures.push(`${service}: ${address}`);
      }
      await sleep(intervalMs);
    }
  })();
  const child = spawnSync(command, args, { encoding: "utf8", ...options });
  running = false;
  await sampler;
  return { status: child.status, stdout: child.stdout, failures };
}

module.exports = { watchOutbound };
