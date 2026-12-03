// Checks in a real browser: axe and the screen width.
// Needs Google Chrome on the host. playwright-core downloads no browser.
const assert = require("node:assert/strict");
const { once } = require("node:events");
const { When, Then, After } = require("@cucumber/cucumber");
const axe = require("axe-core");
const { chromium } = require("playwright-core");
const { createApp } = require("../../src/app");
const { loadConfig } = require("../../src/config");
const { createCatalogRepository } = require("../../src/catalog/repository");

const WCAG_AA = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

When(
  "a browser {int} pixels wide opens page {int} of the product list page",
  { timeout: 30000 },
  async function (width, page) {
    const app = createApp({
      config: loadConfig({}),
      repository: createCatalogRepository(this.catalogData),
    });
    this.webServer = app.listen(0, "127.0.0.1");
    await once(this.webServer, "listening");
    this.browser = await chromium.launch({ channel: "chrome" });
    this.page = await this.browser.newPage({
      viewport: { width, height: 800 },
    });
    const { port } = this.webServer.address();
    await this.page.goto(`http://127.0.0.1:${port}/products?page=${page}`);
  },
);

Then(
  "the axe check shows 0 WCAG 2.2 AA errors",
  { timeout: 30000 },
  async function () {
    await this.page.evaluate(axe.source);
    const violations = await this.page.evaluate(async (values) => {
      const result = await globalThis.axe.run({
        runOnly: { type: "tag", values },
      });
      return result.violations.map(({ id, help }) => `${id}: ${help}`);
    }, WCAG_AA);
    assert.deepEqual(violations, []);
  },
);

Then("the page has no horizontal scroll", async function () {
  const overflow = await this.page.evaluate(() => {
    const root = globalThis.document.documentElement;
    return root.scrollWidth - root.clientWidth;
  });
  assert.equal(overflow, 0);
});

After(async function () {
  if (this.browser) await this.browser.close();
  if (this.webServer) this.webServer.close();
});
