// End-to-end user flows (test table T1 to T36 in docs/web-engineering/testing.md).
// Needs the backend (with seed_demo_team data) and `npm run build && npm run preview` running.
// Run: SEED_DEMO_PASSWORD=... SEED_ADMIN_PASSWORD=... npm run e2e
import { chromium } from "playwright";
import crypto from "node:crypto";
import fs from "node:fs";
const BASE = process.env.FRONTEND_URL ?? "http://127.0.0.1:4173";
const PW = process.env.SEED_DEMO_PASSWORD;
const ADMIN_PW = process.env.SEED_ADMIN_PASSWORD;
if (!PW || !ADMIN_PW) throw new Error("Set SEED_DEMO_PASSWORD and SEED_ADMIN_PASSWORD (same values as the backend seed).");
const OUT = process.argv[2] || "e2e-output";
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined });
const results = [];
async function step(id, name, fn) {
  try { await fn(); results.push({ id, name, result: "Pass" }); console.log("PASS", id, name); }
  catch (e) { results.push({ id, name, result: "Fail", error: String(e).slice(0, 300) }); console.log("FAIL", id, name, String(e).slice(0, 300)); }
}
async function session(email, password = PW) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  await page.goto(`${BASE}/login`);
  await page.fill("#l-email", email);
  await page.fill("#l-pass", password);
  await page.click("button[type=submit]");
  await page.waitForURL("**/dashboard");
  return { ctx, page };
}
const expectText = async (page, text) => { await page.getByText(text, { exact: false }).first().waitFor({ timeout: 5000 }); };

// RFC 6238 TOTP, the same algorithm an authenticator app uses, so the MFA
// test can produce a valid 6-digit code from the enrolment secret.
function totp(base32Secret, offsetSteps = 0) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of base32Secret.replace(/=+$/, "").toUpperCase()) bits += alphabet.indexOf(ch).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + offsetSteps));
  const hmac = crypto.createHmac("sha1", key).update(counter).digest();
  const o = hmac[hmac.length - 1] & 0xf;
  const code = ((hmac.readUInt32BE(o) & 0x7fffffff) % 1_000_000).toString().padStart(6, "0");
  return code;
}

const name = `E2E Liquidity Model ${Date.now().toString().slice(-5)}`;
let modelUrl = "";

{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await step("T1", "Public pages and navigation links work", async () => {
    await page.goto(BASE);
    for (const [label, path] of [["Platform", "/platform"], ["About", "/about"], ["Contact", "/contact"], ["Home", "/"]]) {
      await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: label }).click();
      await page.waitForURL(`${BASE}${path}`);
    }
  });
  await step("T2", "Contact form rejects empty submission with field errors", async () => {
    await page.goto(`${BASE}/contact`);
    await page.click("text=Send request");
    await expectText(page, "Please enter your name.");
    await expectText(page, "Please tick this box to continue.");
    await page.screenshot({ path: `${OUT}/20-contact-validation.png` });
  });
  await step("T3", "Contact form stores a valid request", async () => {
    await page.getByLabel("Full name *").fill("Ayesha Malik");
    await page.getByLabel("Work email *").fill("ayesha@examplebank.pk");
    await page.getByLabel("Organisation *").fill("Example Bank");
    await page.getByLabel("Your role").selectOption("Model validator");
    await page.getByLabel("Message").fill("We govern around 40 models.");
    await page.getByLabel(/student project/).check();
    await page.click("text=Send request");
    await expectText(page, "Thanks, Ayesha.");
    await page.screenshot({ path: `${OUT}/21-contact-success.png` });
  });
  await step("T4", "Wrong password shows an inline error", async () => {
    await page.goto(`${BASE}/login`);
    await page.fill("#l-email", "owner@modelguard.example");
    await page.fill("#l-pass", "wrong-password");
    await page.click("button[type=submit]");
    await expectText(page, "Invalid email or password.");
    await page.screenshot({ path: `${OUT}/22-login-error.png` });
  });
  await step("T5", "Signed-out visit to an app page redirects to sign in", async () => {
    await page.goto(`${BASE}/findings`);
    await page.waitForURL("**/login");
  });
  await ctx.close();
}

{
  const { ctx, page } = await session("owner@modelguard.example");
  await step("T6", "Register model: server-side validation message shown", async () => {
    await page.goto(`${BASE}/models`);
    await page.click("text=+ Register model");
    await page.click("text=Register and submit");
    await expectText(page, "Model name needs at least 3 characters.");
    await page.screenshot({ path: `${OUT}/23-register-validation.png` });
  });
  await step("T7", "Model Owner registers a model (stored in DB)", async () => {
    await page.getByLabel("Model name *").fill(name);
    await page.getByLabel("Business purpose *").fill("Intraday liquidity forecasting");
    await page.getByLabel("Methodology *").fill("ARIMA with exogenous drivers");
    await page.click("text=Register and submit");
    await page.waitForURL("**/models/*");
    modelUrl = new URL(page.url()).pathname;
    await expectText(page, name);
  });
  await step("T8", "Owner cannot start review on own model (button disabled with reason)", async () => {
    if (!(await page.getByRole("button", { name: "Start review" }).isDisabled())) throw new Error("enabled");
    await expectText(page, "You own this model, so you cannot validate it.");
  });
  await step("T22", "FR2 Owner edits model details (validated, audited)", async () => {
    await page.click("button[role=tab]:has-text('Overview')");
    await page.click("button:has-text('Edit details')");
    await page.getByLabel("Methodology *").fill("");
    await page.click(".modal button[type=submit]");
    await expectText(page, "Methodology is required.");
    await page.getByLabel("Methodology *").fill("ARIMA with exogenous drivers, re-estimated monthly");
    await page.click(".modal button[type=submit]");
    await page.locator("#p-overview").getByText("re-estimated monthly").waitFor();
    await page.click("button[role=tab]:has-text('Audit trail')");
    await page.locator("#p-audit").getByText("changed methodology").first().waitFor();
  });
  await step("T23", "FR5 Upload a document version, reject a disallowed type, download", async () => {
    await page.click("button[role=tab]:has-text('Documents')");
    await page.setInputFiles("#doc-file", { name: "payload.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") });
    await page.click("button:has-text('Upload new version')");
    await page.locator("#p-documents").getByText("File type not allowed").waitFor();
    await page.setInputFiles("#doc-file", { name: "model_card.md", mimeType: "text/markdown", buffer: Buffer.from("# Model card v1") });
    await page.fill("#doc-note", "Initial model card");
    await page.click("button:has-text('Upload new version')");
    await page.locator("#p-documents").getByText("Initial model card").waitFor();
    const [dl] = await Promise.all([page.waitForEvent("download"), page.locator("#p-documents").getByRole("button", { name: "Download" }).first().click()]);
    if ((await dl.suggestedFilename()) !== "model_card.md") throw new Error("wrong filename " + (await dl.suggestedFilename()));
    await page.screenshot({ path: `${OUT}/27-documents.png` });
  });
  await ctx.close();
}
{
  const { ctx, page } = await session("validator@modelguard.example");
  await step("T9", "Inventory search runs on the server and finds the new model", async () => {
    await page.goto(`${BASE}/models`);
    await page.fill("#f-q", "Liquidity");
    await page.waitForResponse((r) => r.url().includes("/api/models?") && r.url().includes("q=Liquidity"));
    await expectText(page, name);
  });
  await step("T10", "Validator starts review", async () => {
    await page.goto(`${BASE}${modelUrl}`);
    await page.click("button:has-text('Start review')");
    await page.click(".modal button[type=submit]");
    await expectText(page, "Raise challenge");
  });
  await step("T11", "Challenge requires a reason (required-field validation)", async () => {
    await page.click("button:has-text('Raise challenge')");
    await page.click(".modal button[type=submit]");
    await expectText(page, "This field is required for this action.");
    await page.screenshot({ path: `${OUT}/24-challenge-required.png` });
    await page.getByLabel("Reason *").fill("Backtest window excludes the 2022 stress period");
    await page.click(".modal button[type=submit]");
    await page.locator(".status.st-challenge").first().waitFor();
  });
  await ctx.close();
}
{
  const { ctx, page } = await session("owner@modelguard.example");
  await step("T24", "FR12 Owner gets an in-app notification for the challenge and it opens the model", async () => {
    const bell = page.getByRole("button", { name: /Notifications, \d+ unread/ });
    const label = await bell.getAttribute("aria-label");
    if (/Notifications, 0 unread/.test(label)) throw new Error("no unread notifications");
    await bell.click();
    await page.locator("#dd-notif").getByText(`${name} moved to challenge`).first().click();
    await page.waitForURL(`**${modelUrl}`);
  });
  await ctx.close();
}
{
  const { ctx, page } = await session("owner@modelguard.example");
  await step("T12", "Owner sees the challenge as a finding and responds", async () => {
    await page.goto(`${BASE}${modelUrl}`);
    await page.click("button[role=tab]:has-text('Findings')");
    await page.locator("#p-findings").getByText("Backtest window excludes the 2022 stress period").waitFor();
    await page.click("button:has-text('Respond to challenge')");
    await page.getByLabel("Response *").fill("Extended backtest to 2021-2025 including stress period");
    await page.click(".modal button[type=submit]");
    await page.locator(".status.st-under_review").first().waitFor();
  });
  await ctx.close();
}
{
  const { ctx, page } = await session("committee@modelguard.example");
  await step("T13", "MRM Committee assigns tier with rationale", async () => {
    await page.goto(`${BASE}${modelUrl}`);
    await page.click("button:has-text('Assign tier')");
    await page.getByLabel("Tier *").selectOption("tier_2");
    await page.getByLabel("Rationale *").fill("Material to treasury but not customer facing");
    await page.click(".modal button[type=submit]");
    await page.locator(".tier", { hasText: "Tier 2" }).first().waitFor();
  });
  await step("T14", "MRM Committee signs off", async () => {
    await page.click("button:has-text('Sign off')");
    await page.click(".modal button[type=submit]");
    await page.locator(".status.st-sign_off").first().waitFor();
  });
  await step("T15", "Audit trail shows every step of the workflow", async () => {
    await page.click("button[role=tab]:has-text('Audit trail')");
    for (const t of ["Register model", "Submitted to Under review", "Under review to Challenge", "Challenge to Under review", "Update tier", "Under review to Signed off"]) await page.locator("#p-audit").getByText(t).first().waitFor();
    await page.screenshot({ path: `${OUT}/25-audit-trail.png` });
  });
  await step("T16", "Audit package PDF downloads and is logged", async () => {
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("text=Audit package (PDF)")]);
    if (!(await dl.suggestedFilename()).endsWith(".pdf")) throw new Error("not pdf");
    await page.goto(`${BASE}/reports`);
    await expectText(page, "Export audit package");
  });
  await step("T17", "Findings tracker filters by status (server query)", async () => {
    await page.goto(`${BASE}/findings`);
    await page.selectOption("#ff-status", "in_remediation");
    await page.waitForResponse((r) => r.url().includes("/api/findings?") && r.url().includes("status=in_remediation"));
    await page.locator("tbody").getByText("Backtest window excludes").first().waitFor();
  });
  await step("T18", "Audit log page filters by action type", async () => {
    await page.goto(`${BASE}/audit-log`);
    await page.selectOption("#a-type", "workflow");
    await page.waitForResponse((r) => r.url().includes("category=workflow"));
    await expectText(page, "Workflow:");
  });
  await ctx.close();
}
{
  const { ctx, page } = await session("committee@modelguard.example");
  let fraudUrl = "";
  await step("T25", "FR6 Monitoring chart shows each metric over time", async () => {
    await page.goto(`${BASE}/models?q=Card%20Fraud`);
    await page.locator("tbody a.name", { hasText: "Card Fraud Detector" }).click();
    await page.waitForURL("**/models/*");
    fraudUrl = new URL(page.url()).pathname;
    const chart = page.locator("#p-monitoring svg[role=img]");
    if (!/PSI over 9 readings/.test(await chart.getAttribute("aria-label"))) throw new Error("PSI chart missing");
    await page.getByRole("button", { name: "AUC", exact: true }).click();
    await page.waitForFunction(() => /AUC over 9 readings/.test(document.querySelector("#p-monitoring svg[role=img]")?.getAttribute("aria-label") ?? ""));
    await page.getByRole("button", { name: "KS", exact: true }).click();
    await page.locator("#p-monitoring").getByText("No KS values recorded").waitFor();
  });
  await step("T26", "FR7 Drift alert shown where PSI breaches the threshold (model page, inventory, dashboard)", async () => {
    await page.getByRole("button", { name: "PSI", exact: true }).click();
    await page.locator("#p-monitoring .alert-warning").getByText("Drift alert.").waitFor();
    await page.goto(`${BASE}/models?q=Card%20Fraud`);
    await page.locator("tbody tr", { hasText: "Card Fraud Detector" }).locator("td.num.bad").first().waitFor();
    await page.goto(`${BASE}/dashboard`);
    await page.locator("section", { hasText: "Drift alerts" }).getByText("Card Fraud Detector").first().waitFor();
  });
  await step("T27", "FR7 MRM Committee sets a model-specific threshold; alert clears", async () => {
    await page.goto(`${BASE}${fraudUrl}`);
    await page.click("button:has-text('Set PSI threshold')");
    await page.getByLabel("Threshold *").fill("");
    await page.click(".modal button[type=submit]");
    await expectText(page, "Enter a number between 0 and 10.");
    await page.getByLabel("Threshold *").fill("0.35");
    await page.getByLabel("Rationale *").fill("Merchant mix shift is understood and monitored");
    await page.click(".modal button[type=submit]");
    await page.locator("#p-monitoring").getByText("Alert above 0.35 (model setting)").waitFor();
    if (await page.locator("#p-monitoring .alert-warning").count()) throw new Error("alert still shown");
  });
  await step("T28", "FR10 Portfolio summary Excel export downloads", async () => {
    await page.goto(`${BASE}/reports`);
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click("button:has-text('Export XLSX')")]);
    const file = await dl.path();
    const head = fs.readFileSync(file).subarray(0, 2).toString();
    if (head !== "PK") throw new Error("not an xlsx (zip) file");
  });
  await step("T29", "FR11 Regulatory reference lists mappings and filters by guidance", async () => {
    await page.goto(`${BASE}/regulatory`);
    await page.locator("tbody tr").first().waitFor();
    const all = await page.locator("tbody tr").count();
    const chips = page.getByRole("group", { name: "Filter by guidance" }).getByRole("button");
    await chips.nth(1).click();
    const filtered = await page.locator("tbody tr").count();
    if (!(all >= 10 && filtered > 0 && filtered < all)) throw new Error(`rows all=${all} filtered=${filtered}`);
  });
  await ctx.close();
}
{
  const { ctx, page } = await session("auditor@modelguard.example");
  await step("T19", "Auditor is read-only (no workflow buttons enabled, no upload)", async () => {
    await page.goto(`${BASE}/models`);
    if (!(await page.getByRole("button", { name: /register model/i }).isDisabled())) throw new Error("register enabled");
    await page.goto(`${BASE}/admin`);
    await page.waitForURL("**/dashboard");
  });
  await ctx.close();
}
{
  const { ctx, page } = await session("admin@modelguard.example", ADMIN_PW);
  await step("T20", "Admin sees the stored demo request and marks it handled", async () => {
    await page.goto(`${BASE}/admin`);
    await expectText(page, "Ayesha Malik");
    await page.locator(".finding", { hasText: "Ayesha Malik" }).getByRole("button", { name: "Mark handled" }).click();
    await page.locator(".finding", { hasText: "Ayesha Malik" }).getByText("Handled").first().waitFor();
    await page.screenshot({ path: `${OUT}/26-admin-requests.png`, fullPage: true });
  });
  await step("T21", "Admin grants a role (CRUD on user roles)", async () => {
    const row = page.locator("tr", { hasText: "Omar Farooq" });
    await row.getByRole("button", { name: "Validator" }).click();
    await expectText(page, "granted Validator");
    await row.getByRole("button", { name: "Validator" }).click();
    await expectText(page, "revoked Validator");
  });
  await ctx.close();
}
const mfaEmail = `mfa.tester.${Date.now().toString().slice(-6)}@modelguard.example`;
const mfaPassword = "Tester-" + Date.now().toString().slice(-6);
{
  const { ctx, page } = await session("admin@modelguard.example", ADMIN_PW);
  await step("T30", "FR13 Admin adds a user (server validation shown, then created)", async () => {
    await page.goto(`${BASE}/admin`);
    await page.getByLabel("Full name *").fill("MFA Tester");
    await page.getByLabel("Email *").fill(mfaEmail);
    await page.getByLabel("Initial password *").fill("short");
    await page.click("button:has-text('Add user')");
    await expectText(page, "Use at least 8 characters.");
    await page.getByLabel("Initial password *").fill(mfaPassword);
    await page.getByLabel("Initial role").selectOption("auditor");
    await page.click("button:has-text('Add user')");
    await page.locator("tr", { hasText: mfaEmail }).waitFor();
  });
  await step("T31", "FR13 Admin changes the default PSI threshold (validated)", async () => {
    const input = page.getByLabel("Default PSI drift threshold");
    await input.fill("5");
    await page.click("button:has-text('Save setting')");
    await expectText(page, "Enter a value above 0 and at most 2.");
    await input.fill("0.2");
    await page.click("button:has-text('Save setting')");
    await expectText(page, "Default PSI threshold saved.");
  });
  await ctx.close();
}
{
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  let secret = "";
  await step("T32", "FR1/NFR5 User turns on two-factor sign-in (TOTP)", async () => {
    await page.goto(`${BASE}/login`);
    await page.fill("#l-email", mfaEmail);
    await page.fill("#l-pass", mfaPassword);
    await page.click("button[type=submit]");
    await page.waitForURL("**/dashboard");
    await page.goto(`${BASE}/security`);
    await page.click("button:has-text('Set up two-factor')");
    secret = (await page.locator(".secret").textContent()).trim();
    await page.getByLabel("6-digit code").fill(totp(secret));
    await page.click("button:has-text('Turn on two-factor')");
    await expectText(page, "Save your recovery codes");
    await page.click("button:has-text(\"I've saved them\")");
    await expectText(page, "Two-factor authentication is on");
  });
  await step("T33", "FR1/NFR5 Sign-in now needs the code; a wrong code is rejected", async () => {
    await page.getByRole("button", { name: "Account menu" }).click();
    await page.click("#dd-user button:has-text('Sign out')");
    await page.waitForURL("**/login");
    await page.fill("#l-email", mfaEmail);
    await page.fill("#l-pass", mfaPassword);
    await page.click("button[type=submit]");
    await page.getByLabel("Code").waitFor();
    await page.getByLabel("Code").fill("000000");
    await page.click("button:has-text('Verify code')");
    await expectText(page, "Invalid or expired code.");
    await page.getByLabel("Code").fill(totp(secret));
    await page.click("button:has-text('Verify code')");
    await page.waitForURL("**/dashboard");
  });
  await ctx.close();
}
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  await step("T34", "Responsive: mobile menu opens and navigates", async () => {
    await page.goto(BASE);
    await page.waitForLoadState("networkidle");
    // The button's label switches from "Menu" to "Close" when opened, so
    // locate it by what it controls rather than by its text.
    const toggle = page.locator("button[aria-controls=main-nav]");
    if ((await toggle.textContent()) !== "Menu") throw new Error("toggle not labelled Menu");
    await toggle.click();
    if ((await toggle.getAttribute("aria-expanded")) !== "true") throw new Error("menu not expanded");
    if ((await toggle.textContent()) !== "Close") throw new Error("toggle not relabelled Close");
    await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "About" }).click();
    await page.waitForURL(`${BASE}/about`);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 0) throw new Error("horizontal overflow " + overflow);
  });
  await ctx.close();
}
{
  const { ctx, page } = await session("owner@modelguard.example");
  await step("T35", "Keyboard: skip link, focusable controls, dialog closes with Escape and returns focus", async () => {
    await page.goto(`${BASE}/models`);
    await page.waitForLoadState("networkidle");
    await page.getByRole("heading", { name: "Model inventory" }).waitFor();
    await page.keyboard.press("Tab");
    const first = await page.evaluate(() => document.activeElement?.textContent?.trim());
    if (first !== "Skip to content") throw new Error("first Tab stop was " + first);
    await page.keyboard.press("Enter");
    const register = page.getByRole("button", { name: "+ Register model" });
    await register.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("dialog").waitFor();
    const inDialog = await page.evaluate(() => !!document.activeElement?.closest("[role=dialog]"));
    if (!inDialog) throw new Error("focus did not move into the dialog");
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "detached" });
    const back = await page.evaluate(() => document.activeElement?.textContent?.trim());
    if (back !== "+ Register model") throw new Error("focus returned to " + back);
  });
  await ctx.close();
}
{
  // Every internal link on every page leads to a real page (no 404 page, no console errors).
  const { ctx, page } = await session("validator@modelguard.example");
  await step("T36", "All links on every public and app page work (no broken links)", async () => {
    const start = ["/", "/platform", "/about", "/contact", "/dashboard", "/models", "/findings", "/reports", "/audit-log", "/regulatory", "/security"];
    const seen = new Set();
    const queue = [...start];
    const broken = [];
    const errors = [];
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    while (queue.length) {
      const path = queue.shift();
      if (seen.has(path)) continue;
      seen.add(path);
      await page.goto(`${BASE}${path}`);
      await page.waitForLoadState("networkidle");
      if (await page.getByText("That page doesn't exist").count()) broken.push(path);
      const hrefs = await page.$$eval("a[href]", (as) => as.map((a) => a.getAttribute("href")));
      for (const h of hrefs) {
        if (!h || !h.startsWith("/")) continue;
        const clean = h.split("#")[0].split("?")[0] || "/";
        if (clean === "/login" || clean === "/admin") continue;
        if (/^\/models\/[0-9a-f-]{36}$/.test(clean) && [...seen].some((x) => x.startsWith("/models/"))) continue;
        if (!seen.has(clean)) queue.push(clean);
      }
    }
    console.log(`   crawled ${seen.size} pages`);
    if (broken.length) throw new Error("broken: " + broken.join(", "));
    if (errors.length) throw new Error("console errors: " + errors.slice(0, 3).join(" | "));
  });
  await ctx.close();
}
fs.writeFileSync(`${OUT}/e2e-results.json`, JSON.stringify(results, null, 1));
console.log(results.filter((r) => r.result === "Pass").length, "/", results.length, "passed");
await browser.close();
