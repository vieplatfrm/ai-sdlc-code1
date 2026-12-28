// The smoke command of the deployment base (PBI #62, REQ-11 to REQ-15).
// It loads only Node.js built-in modules (REQ-14).
// Run: node src/deploy/smoke.js. Env SMOKE_BASE_URL replaces the HTTPS address.
// HTTP_PORT and HTTPS_PORT: the proxy ports (default 8080 and 8443).
"use strict";
const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const https = require("node:https");
const path = require("node:path");

const REQUEST_MS = 5000;
const TOTAL_MS = 30000;
const SHOP_WORDS = /checkout|payment|order/i;

// Only the host name "localhost" may use an untrusted certificate (REQ-15).
function tlsOptions(hostname) {
  return { rejectUnauthorized: hostname !== "localhost" };
}

// GET a URL. Gives { status, headers, body }. Rejects on error or time out.
function get(url, { timeoutMs = REQUEST_MS, ...extra } = {}) {
  const target = new URL(url);
  const secure = target.protocol === "https:";
  const options = { ...(secure ? tlsOptions(target.hostname) : {}), ...extra };
  return new Promise((resolve, reject) => {
    const req = (secure ? https : http).get(url, options, (res) => {
      const chunks = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () =>
        resolve({
          status: res.statusCode,
          headers: res.headers,
          body: Buffer.concat(chunks).toString("utf8"),
        }),
      );
      res.on("error", reject);
    });
    req.setTimeout(timeoutMs, () =>
      req.destroy(new Error(`no answer in ${timeoutMs} ms`)),
    );
    req.on("error", reject);
  });
}

function expect(condition, reason) {
  if (!condition) throw new Error(reason);
}

function parseJson(body, what) {
  try {
    return JSON.parse(body);
  } catch {
    throw new Error(`${what} is not JSON`);
  }
}

// The values of the host file that deploy.sh gives to Compose.
// It reads comments, quotes and "export" as Compose does.
function hostFile(home) {
  const file = path.join(home || "", ".config", "shoplite", "demo.env");
  const values = {};
  if (!home || !fs.existsSync(file)) return values;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*(?:export\s+)?(\w+)\s*=\s*(.*)$/);
    if (!match) continue;
    const [, name, rest] = match;
    const quoted = rest.match(/^(["'])(.*?)\1/);
    values[name] = quoted ? quoted[2] : rest.replace(/\s+#.*$/, "").trim();
  }
  return values;
}

// The proxy ports with the Compose rule: the environment, then the host file,
// then the default. An empty value gives the default.
function hostPorts(env = process.env) {
  const file = hostFile(env.HOME);
  const port = (name, fallback) => {
    const value = (env[name] ?? file[name]) || fallback;
    expect(/^\d+$/.test(value), `${name} is not a port number: ${value}`);
    return value;
  };
  return {
    http: port("HTTP_PORT", "8080"),
    https: port("HTTPS_PORT", "8443"),
  };
}

// A redirect is good when it is 301 or 308 to https on the same host and port.
function redirectOk(status, location, hostname, port = "") {
  if (status !== 301 && status !== 308) return false;
  try {
    const target = new URL(location);
    return (
      target.protocol === "https:" &&
      target.hostname === hostname &&
      // URL drops the default port, so an empty port means 443.
      (target.port || "443") === (port || "443")
    );
  } catch {
    return false;
  }
}

// Each check: { name, fn(ctx) }. A check fails when it throws.
// A new check is one more entry in this list (Maintainability).
const checks = [
  {
    name: "health",
    async fn({ url, fetch }) {
      const res = await fetch(url("/health"));
      expect(res.status === 200, `status ${res.status}`);
      const data = parseJson(res.body, "body");
      expect(data.status === "ok", `status field is ${data.status}`);
    },
  },
  {
    name: "products",
    async fn({ url, fetch }) {
      const res = await fetch(url("/api/products"));
      expect(res.status === 200, `status ${res.status}`);
      const data = parseJson(res.body, "body");
      const products = data.products;
      expect(Array.isArray(products), "no product list");
      expect(products.length >= 1, "0 products");
    },
  },
  {
    name: "cart page",
    async fn({ url, fetch }) {
      const res = await fetch(url("/cart"));
      expect(res.status === 200, `status ${res.status}`);
    },
  },
  {
    // Read-only: GET /checkout only gives the page. It places no order (T-09).
    name: "checkout page",
    async fn({ url, fetch }) {
      const res = await fetch(url("/checkout"));
      expect(res.status === 200, `status ${res.status}`);
    },
  },
  {
    name: "redirect",
    async fn({ httpUrl, fetch, hostname, port }) {
      const res = await fetch(httpUrl);
      const location = res.headers.location;
      expect(
        redirectOk(res.status, location, hostname, port),
        `status ${res.status}, location ${location}`,
      );
    },
  },
  {
    name: "thin page",
    async fn({ url, fetch }) {
      const res = await fetch(url("/foundation"));
      expect(res.status === 200, `status ${res.status}`);
      expect(res.body.includes("ShopLite"), 'no text "ShopLite"');
      const links = res.body.match(/href=["']\/products["']/g) || [];
      expect(links.length === 1, `${links.length} links to /products`);
      const word = res.body.replace(/<[^>]*>/g, " ").match(SHOP_WORDS);
      expect(!word, `shop text "${word && word[0]}"`);
    },
  },
  {
    // Read-only and needs no order: a random valid reference has no order,
    // so the page must give the fixed 404 with the privacy headers (PBI #57).
    name: "order page",
    async fn({ url, fetch }) {
      const reference = crypto.randomBytes(16).toString("base64url");
      const res = await fetch(url(`/orders/${reference}`));
      expect(res.status === 404, `status ${res.status}`);
      expect(res.body.includes("Order not found"), 'no text "Order not found"');
      const want = {
        "cache-control": "no-store",
        "x-robots-tag": "noindex",
        "referrer-policy": "no-referrer",
      };
      for (const [name, value] of Object.entries(want)) {
        expect(res.headers[name] === value, `header ${name} is not ${value}`);
      }
    },
  },
];

// Run all checks in order. Print one line for each. Give the exit code.
async function run(options = {}) {
  const {
    env = process.env,
    requestMs = REQUEST_MS,
    totalMs = TOTAL_MS,
    requestOptions = {},
    out = console.log,
  } = options;
  const list = options.checks || checks;
  let baseUrl = options.baseUrl || env.SMOKE_BASE_URL;
  if (!baseUrl) baseUrl = `https://localhost:${hostPorts(env).https}`;
  const base = new URL(baseUrl);
  // SMOKE_BASE_URL replaces only the HTTPS address, not the HTTP port.
  const httpUrl =
    options.httpUrl || `http://${base.hostname}:${hostPorts(env).http}/`;
  const deadline = Date.now() + totalMs;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), totalMs);

  const fetch = (url) =>
    get(url, {
      ...requestOptions,
      timeoutMs: Math.max(1, Math.min(requestMs, deadline - Date.now())),
    });
  const ctx = {
    url: (path) => new URL(path, base).href,
    httpUrl,
    fetch,
    hostname: base.hostname,
    port: base.port,
  };

  let failed = 0;
  for (const { name, fn } of list) {
    let reason = null;
    if (stop.signal.aborted) {
      reason = "time limit reached";
    } else {
      try {
        await Promise.race([
          fn(ctx),
          new Promise((_, reject) =>
            stop.signal.addEventListener("abort", () =>
              reject(new Error("time limit reached")),
            ),
          ),
        ]);
      } catch (error) {
        reason = error.message || String(error.code || error);
      }
    }
    if (reason === null) out(`PASS ${name}`);
    else {
      failed += 1;
      out(`FAIL ${name}: ${reason}`);
    }
  }
  clearTimeout(timer);
  return failed === 0 ? 0 : 1;
}

module.exports = { checks, get, hostPorts, redirectOk, run, tlsOptions };

if (require.main === module) {
  run().then(
    (code) => process.exit(code),
    (error) => {
      console.error(`error: ${error.message}`);
      process.exit(1);
    },
  );
}
