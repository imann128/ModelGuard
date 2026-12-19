// Accessibility audit against the real running app (a live dev server +
// live backend), not jsdom -- axe-core needs real layout/computed style
// (contrast ratios, focus order) that jsdom doesn't provide.
//
// Prerequisites (all local, nothing external):
//   1. Backend running (e.g. `uvicorn app.main:app`), migrated, with
//      app/db/append_only.sql applied and an admin seeded
//      (`python -m scripts.seed_admin`; `seed_demo_data` too, so the
//      model-detail page has a real model to open).
//   2. Frontend dev server running (`npm run dev`), proxying /api to the
//      backend (see vite.config.ts).
//
// Run with `npm run audit:a11y`, or override the defaults below via env
// vars (FRONTEND_URL, ADMIN_EMAIL, ADMIN_PASSWORD).
//
// Results: a violation-by-violation summary on stdout, plus the full
// axe-core output written to a11y-audit-results.json (git-ignored --
// this is a point-in-time report, not something to keep committing).
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const BASE = process.env.FRONTEND_URL ?? "http://127.0.0.1:5173";
const EMAIL = process.env.ADMIN_EMAIL ?? "admin@modelguard.example";
const PASSWORD = process.env.ADMIN_PASSWORD ?? process.env.SEED_ADMIN_PASSWORD ?? "";
if (!PASSWORD) throw new Error("Set ADMIN_PASSWORD (the seeded admin password) before running the audit.");

// PLAYWRIGHT_CHROMIUM_PATH is only needed in an environment whose
// pre-installed Chromium revision doesn't match this project's installed
// `playwright` package version (e.g. a locked-down sandbox that can't
// fetch a new browser build) -- on a normal machine, `npx playwright
// install chromium` once beforehand is enough and this stays unset.
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined });
const context = await browser.newContext();
const page = await context.newPage();
const results = {};

async function scan(name, url) {
  await page.goto(`${BASE}${url}`, { waitUntil: "networkidle" });
  const r = await new AxeBuilder({ page }).analyze();
  results[name] = {
    url,
    violations: r.violations.map((v) => ({
      id: v.id,
      impact: v.impact,
      description: v.description,
      help: v.help,
      helpUrl: v.helpUrl,
      nodes: v.nodes.map((n) => ({ target: n.target, html: n.html, failureSummary: n.failureSummary })),
    })),
  };
  console.log(`${name}: ${r.violations.length} violation type(s)`);
  for (const v of r.violations) {
    console.log(`  [${v.impact}] ${v.id}: ${v.help} (${v.nodes.length} node(s))`);
  }
}

// 1. Login page, unauthenticated.
await scan("login", "/login");

// 2. Log in through the real UI (not localStorage injection -- exercises
// the actual form, the same path a screen reader user would take).
await page.goto(`${BASE}/login`, { waitUntil: "networkidle" });
await page.getByLabel("Email").fill(EMAIL);
await page.getByLabel("Password").fill(PASSWORD);
await page.getByRole("button", { name: /sign in/i }).click();
await page.waitForURL(`${BASE}/models`);

// 3. Model list (real seeded data: stat tiles, search/filter controls, rows).
await scan("model_list", "/models");

// 4. Model detail -- open whichever model sorts first rather than a
// hardcoded name, so this still works against a freshly-seeded or
// differently-named demo dataset.
await page.goto(`${BASE}/models`, { waitUntil: "networkidle" });
const firstModelLink = page.locator('a[href^="/models/"]').first();
if ((await firstModelLink.count()) > 0) {
  await firstModelLink.click();
  await page.waitForURL(/\/models\/.+/);
  await scan("model_detail", page.url().replace(BASE, ""));
} else {
  console.log("model_detail: skipped (no models in the database -- run scripts.seed_demo_data first)");
}

// 5. Admin panel.
await scan("admin", "/admin");

// 6. Security / MFA self-service page.
await scan("security", "/security");

await browser.close();

const outPath = path.join(__dirname, "..", "a11y-audit-results.json");
fs.writeFileSync(outPath, JSON.stringify(results, null, 2));

const totalViolations = Object.values(results).reduce((sum, r) => sum + r.violations.length, 0);
console.log(`\nTotal violation types across ${Object.keys(results).length} page(s): ${totalViolations}`);
console.log(`Full results written to ${outPath}`);
if (totalViolations > 0) process.exitCode = 1;
