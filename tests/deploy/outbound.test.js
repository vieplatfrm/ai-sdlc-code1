// Unit tests of the outgoing connection record of TC-66, with a real child
// process, a fake sampler and no Docker.
// TC-79, REQ-21, regression tests for F-03 (PBI #62, T-14).
const { describe, test, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { watchOutbound } = require("./outbound");

const SERVICES = ["app", "backup", "proxy"];
const OUTSIDE = "93.184.216.34";

// The child creates `running`, waits for `seen` (3 s at most), then removes
// `running`. So `running` exists only while the child runs.
const CHILD = `
const fs = require("node:fs");
const [running, seen] = process.argv.slice(1);
fs.writeFileSync(running, "");
const end = Date.now() + 3000;
const timer = setInterval(() => {
  if (!fs.existsSync(seen) && Date.now() < end) return;
  clearInterval(timer);
  fs.rmSync(running);
}, 10);
`;

let dir, running, seen;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "outbound-"));
  running = path.join(dir, "running");
  seen = path.join(dir, "seen");
});
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

const watch = (sample, { intervalMs = 20, code = CHILD } = {}) =>
  watchOutbound({
    command: process.execPath,
    args: ["-e", code, running, seen],
    options: { timeout: 10000 },
    services: SERVICES,
    sample,
    intervalMs,
  });
const local = { ok: true, addresses: [] };

for (const target of SERVICES) {
  describe(`TC-79 ${target}`, () => {
    test("an outside address only while the child runs is reported", async () => {
      const result = await watch(async (service) => {
        if (service !== target || !fs.existsSync(running)) return local;
        fs.writeFileSync(seen, "");
        return { ok: true, addresses: [OUTSIDE] };
      });
      assert.equal(result.status, 0);
      assert.deepEqual(result.failures, [`${target}: ${OUTSIDE}`]);
    });

    test("an outside address only after the child ends is reported", async () => {
      // The interval is longer than the run: only the last sample can see it.
      const ended = path.join(dir, "ended");
      const code = `setTimeout(() => require("node:fs").writeFileSync(${JSON.stringify(ended)}, ""), 300);`;
      const result = await watch(
        async (service) =>
          service === target && fs.existsSync(ended)
            ? { ok: true, addresses: [OUTSIDE] }
            : local,
        { intervalMs: 2000, code },
      );
      assert.equal(result.status, 0);
      assert.deepEqual(result.failures, [`${target}: ${OUTSIDE}`]);
    });

    test("0 good samples is a failure that names the service", async () => {
      fs.writeFileSync(seen, "");
      const result = await watch(async (service) =>
        service === target ? { ok: false, addresses: [] } : local,
      );
      assert.deepEqual(result.failures, [`${target}: 0 good samples`]);
    });

    test("local addresses only pass", async () => {
      fs.writeFileSync(seen, "");
      const result = await watch(async () => local);
      assert.equal(result.status, 0);
      assert.deepEqual(result.failures, []);
    });
  });
}
