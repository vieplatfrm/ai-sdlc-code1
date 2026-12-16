// REQ-08 port check, to run from another host (PBI #62, T-15, TC-56 part 2).
// It needs no Docker, no deploy and no host file. Built-in modules only.
const net = require("node:net");

const APP_PORT = 3000;

function connect(host, port, timeoutMs = 5000) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const done = (result) => {
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(timeoutMs, () => done("timeout"));
    socket.once("connect", () => done("accepted"));
    socket.once("error", (e) => done(e.code || e.message));
  });
}

// Prints one line for each port, or for each wrong value. Gives the exit code.
async function checkPorts({
  env,
  connect: probe = connect,
  log = console.log,
}) {
  const value = (name) => (env[name] || "").trim();
  const errors = [];
  if (!value("SHOPLITE_HOST")) {
    errors.push("FAIL SHOPLITE_HOST: set it to the address of the demo host");
  }
  for (const name of ["HTTP_PORT", "HTTPS_PORT"]) {
    // No fallback to 80 or 443: another service can answer there.
    const port = value(name);
    if (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
      errors.push(`FAIL ${name}: set it to the proxy port, 1 to 65535`);
    }
  }
  if (errors.length > 0) {
    errors.forEach((line) => log(line));
    return 1;
  }

  const checks = [
    { port: Number(value("HTTP_PORT")), label: "HTTP", want: "accepted" },
    { port: Number(value("HTTPS_PORT")), label: "HTTPS", want: "accepted" },
    { port: APP_PORT, label: "app", want: "ECONNREFUSED" },
  ];
  const results = await Promise.all(
    checks.map(({ port }) => probe(value("SHOPLITE_HOST"), port)),
  );
  let code = 0;
  checks.forEach(({ port, label, want }, i) => {
    const ok = results[i] === want;
    if (!ok) code = 1;
    const detail = ok ? "" : `, expected ${want}`;
    log(
      `${ok ? "PASS" : "FAIL"} port ${port} (${label}): ${results[i]}${detail}`,
    );
  });
  return code;
}

if (require.main === module) {
  checkPorts({ env: process.env }).then(
    (code) => {
      process.exitCode = code;
    },
    (error) => {
      console.error(`FAIL: ${error.message}`);
      process.exitCode = 1;
    },
  );
}

module.exports = { checkPorts };
