// The smoke command of the deployment base (PBI #62, REQ-11 to REQ-15).
// It loads only Node.js built-in modules (REQ-14).
// Run: node src/deploy/smoke.js. Env SMOKE_BASE_URL (default https://localhost).
"use strict";
const http = require("node:http");
const https = require("node:https");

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

// A redirect is good when it is 301 or 308 to https on the same host.
function redirectOk(status, location, hostname) {
  if (status !== 301 && status !== 308) return false;
  try {
    const target = new URL(location);
    return target.protocol === "https:" && target.hostname === hostname;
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
      const items = Array.isArray(data) ? data : data.items;
      expect(Array.isArray(items), "no item list");
      expect(items.length >= 1, "0 products");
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
    name: "redirect",
    async fn({ httpUrl, fetch, hostname }) {
      const res = await fetch(httpUrl);
      const location = res.headers.location;
      expect(
        redirectOk(res.status, location, hostname),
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
];

// Run all checks in order. Print one line for each. Give the exit code.
async function run(options = {}) {
  const {
    baseUrl = process.env.SMOKE_BASE_URL || "https://localhost",
    requestMs = REQUEST_MS,
    totalMs = TOTAL_MS,
    requestOptions = {},
    out = console.log,
  } = options;
  const list = options.checks || checks;
  const base = new URL(baseUrl);
  const httpBase = new URL(baseUrl);
  httpBase.protocol = "http:";
  httpBase.port = "";
  const httpUrl = options.httpUrl || httpBase.origin + "/";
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

module.exports = { checks, get, redirectOk, run, tlsOptions };

if (require.main === module) {
  run().then((code) => process.exit(code));
}
