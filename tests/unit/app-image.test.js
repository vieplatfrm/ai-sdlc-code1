// TC-42: static checks of the app image files. They run without Docker.
// TC-48 (the file list of a built image) needs Docker and runs in T-06/T-08.
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const DEPLOY = path.join(__dirname, "..", "..", "src", "deploy");

// Lines of a file without comments and blank lines. A "\" joins lines.
function lines(name) {
  return fs
    .readFileSync(path.join(DEPLOY, name), "utf8")
    .replace(/\\\r?\n/g, " ")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "" && !line.startsWith("#"));
}

// The Dockerfile split into its stages. Each stage starts with FROM.
function stages() {
  const result = [];
  for (const line of lines("app.Dockerfile")) {
    if (/^FROM\s/i.test(line)) result.push([]);
    assert.ok(result.length > 0, "the first instruction must be FROM");
    result[result.length - 1].push(line);
  }
  return result;
}

const SECRET_NAME =
  /SECRET|TOKEN|PASSWORD|PASSWD|PWD|API_?KEY|PRIVATE|CREDENTIAL|AUTH/i;

// ENV and ARG names that look like secrets (TH-18, REQ-20).
function secretSettings(instructions) {
  return instructions.filter((line) => {
    const match = /^(ENV|ARG)\s+(.*)$/i.exec(line);
    if (!match) return false;
    const names = match[2]
      .split(/\s+/)
      .map((pair) => pair.split("=")[0])
      .filter(Boolean);
    return names.some((name) => SECRET_NAME.test(name));
  });
}

test("REQ-20: both stages use the same pinned node:22 bookworm-slim (TH-24)", () => {
  const froms = stages().map((stage) => stage[0]);
  assert.equal(froms.length, 2, "one build stage and one run stage");
  assert.match(froms[0], /^FROM node:22\.\d+\.\d+-bookworm-slim AS build$/);
  assert.match(froms[1], /^FROM node:22\.\d+\.\d+-bookworm-slim$/);
  const tags = froms.map((line) => line.split(/\s+/)[1]);
  assert.equal(new Set(tags).size, 1, "change the two versions together");
});

test("REQ-20: the build stage installs from the lock file without dev packages", () => {
  const [build, run] = stages();
  const text = build.join("\n");
  assert.match(text, /^RUN npm ci --omit=dev\b/m);
  assert.match(text, /^COPY package\.json package-lock\.json \.\/$/m);
  assert.match(text, /apt-get install .*\bpython3\b.*\bmake\b.*\bg\+\+/);
  const all = [...build, ...run].join("\n");
  assert.doesNotMatch(all, /npm (install|i)\b/, "use npm ci only");
  assert.doesNotMatch(run.join("\n"), /apt-get|python3|g\+\+/);
});

test("REQ-20: the run stage starts as the user node with /data owned by node (TH-22)", () => {
  const run = stages()[1];
  const users = run.filter((line) => /^USER\s/i.test(line));
  assert.deepEqual(users, ["USER node"]);
  const userAt = run.indexOf("USER node");
  const cmdAt = run.findIndex((line) => /^CMD\s/.test(line));
  assert.ok(cmdAt > userAt, "CMD comes after USER node");
  assert.equal(run[cmdAt], 'CMD ["node", "src/server.js"]');
  const chown = run.find((line) => /chown node:node/.test(line));
  assert.ok(chown, "a RUN line gives the volume folders to node");
  assert.ok(run.indexOf(chown) < userAt, "chown runs as root, before USER");
  assert.match(chown, /\/data\b/);
  assert.match(chown, /\/backups\b/);
});

test("REQ-05: the run stage labels the image with the commit", () => {
  const run = stages()[1].join("\n");
  assert.match(run, /^ARG SHOPLITE_COMMIT(=\S+)?$/m);
  assert.match(
    run,
    /^LABEL org\.opencontainers\.image\.revision="?\$\{?SHOPLITE_COMMIT\}?"?$/m,
  );
});

test("REQ-20: no secret in ENV or ARG and no secret file copied (TH-18)", () => {
  const all = stages().flat();
  assert.deepEqual(secretSettings(all), []);
  const copies = all.filter((line) => /^(COPY|ADD)\s/i.test(line));
  for (const line of copies) {
    assert.doesNotMatch(line, /\.env|\.git|\.db\b|tests/, line);
  }
  assert.ok(
    copies.some((line) => /^COPY src \.\/src$/.test(line)),
    "copy only the src folder of the repo",
  );
});

test("the secret check finds secret names in ENV and ARG", () => {
  const found = secretSettings([
    "ENV NODE_ENV=production",
    "ARG SHOPLITE_COMMIT=unknown",
    "ENV DB_PATH=/data/catalog.db PAYMENT_TOKEN=x",
    "ARG api_key",
    "ENV SECRET value",
  ]);
  assert.deepEqual(found, [
    "ENV DB_PATH=/data/catalog.db PAYMENT_TOKEN=x",
    "ARG api_key",
    "ENV SECRET value",
  ]);
});

test("REQ-20: the ignore file sends only the app files (TH-18)", () => {
  const rules = lines("app.Dockerfile.dockerignore");
  assert.equal(rules[0], "*", "deny all files first");
  const allowed = rules.filter((rule) => rule.startsWith("!"));
  assert.deepEqual(allowed.sort(), [
    "!package-lock.json",
    "!package.json",
    "!src",
  ]);
  // Docker applies the last matching rule. Put the excludes after the allows.
  const lastAllow = Math.max(...allowed.map((rule) => rules.indexOf(rule)));
  for (const pattern of [".git", ".env*", "*.db", "*.db-*", "tests"]) {
    const at = rules.indexOf(`**/${pattern}`);
    assert.ok(at > lastAllow, `**/${pattern} is excluded after the allows`);
  }
});
