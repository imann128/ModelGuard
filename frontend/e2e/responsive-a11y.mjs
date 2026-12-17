// Responsive + accessibility sweep: every page at 1440/768/390 px, checks horizontal
// overflow, console errors and axe-core WCAG A/AA rules, and saves screenshots.
// Run: SEED_DEMO_PASSWORD=... SEED_ADMIN_PASSWORD=... npm run e2e:a11y
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";

const BASE = process.env.FRONTEND_URL ?? "http://127.0.0.1:4173";
const PW = process.env.SEED_DEMO_PASSWORD;
const ADMIN_PW = process.env.SEED_ADMIN_PASSWORD;
if (!PW || !ADMIN_PW) throw new Error("Set SEED_DEMO_PASSWORD and SEED_ADMIN_PASSWORD (same values as the backend seed).");
const OUT = process.argv[2] || "e2e-output";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined });
const report = [];

async function login(page, email, password = PW) {
  await page.goto(`${BASE}/login`);
  await page.fill("#l-email", email);
  await page.fill("#l-pass", password);
  await page.click("button[type=submit]");
  await page.waitForURL("**/dashboard");
}

async function visit(page, name, url, width, opts = {}) {
  const errors = [];
  page.removeAllListeners("console");
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(`${BASE}${url}`);
  await page.waitForLoadState("networkidle");
  if (opts.after) await opts.after(page);
  await page.waitForTimeout(300);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  const file = `${OUT}/${name}-${width}.png`;
  await page.screenshot({ path: file, fullPage: opts.full !== false });
  report.push({ name, width, overflow, consoleErrors: errors, axe: axe.violations.map((v) => `${v.id} (${v.impact}) x${v.nodes.length}: ${v.nodes.slice(0,2).map(n=>n.target.join(" ")).join(" | ")}`) });
}

const publicPages = [["01-home", "/"], ["02-platform", "/platform"], ["03-about", "/about"], ["04-contact", "/contact"], ["05-login", "/login"]];
for (const width of [1440, 768, 390]) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await ctx.newPage();
  for (const [n, u] of publicPages) await visit(page, n, u, width);
  await ctx.close();
}

const apps = [["10-dashboard", "/dashboard"], ["11-models", "/models"], ["13-findings", "/findings"], ["14-reports", "/reports"], ["15-audit-log", "/audit-log"], ["16-regulatory", "/regulatory"], ["17-security", "/security"]];
for (const width of [1440, 768, 390]) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await ctx.newPage();
  await login(page, "validator@modelguard.example");
  for (const [n, u] of apps) await visit(page, n, u, width);
  await page.goto(`${BASE}/models?q=Card`);
  await page.waitForLoadState("networkidle");
  const href = await page.getAttribute("tbody tr a.name", "href");
  await visit(page, "12-model-detail", href, width);
  await ctx.close();
}
for (const width of [1440, 768, 390]) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 } });
  const page = await ctx.newPage();
  await login(page, "admin@modelguard.example", ADMIN_PW);
  await visit(page, "18-admin", "/admin", width);
  await ctx.close();
}
fs.writeFileSync(`${OUT}/report.json`, JSON.stringify(report, null, 1));
for (const r of report) {
  if (r.overflow > 0 || r.consoleErrors.length || r.axe.length) console.log(r.name, r.width, "overflow", r.overflow, r.consoleErrors, r.axe);
}
console.log("checked", report.length);
await browser.close();
