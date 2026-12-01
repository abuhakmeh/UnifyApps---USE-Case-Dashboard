// Background job helper: signs in to UnifyApps with ORBIT_EMAIL / ORBIT_PASSWORD, opens each
// demo link and saves a screenshot of its main page plus the text it shows.
//   node artifact/orbit-capture/capture.mjs targets.json out-dir
// targets.json: [{ "id": "...", "url": "https://..." }]  →  out-dir/<id>.jpg, out-dir/<id>.json, out-dir/report.json
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const [, , targetsFile, outDir] = process.argv;
if (!targetsFile || !outDir) { console.error("usage: capture.mjs targets.json out-dir"); process.exit(2); }
const targets = JSON.parse(fs.readFileSync(targetsFile, "utf8"));
fs.mkdirSync(outDir, { recursive: true });
const report = { startedAt: new Date().toISOString(), loggedIn: {}, results: [] };
const save = () => fs.writeFileSync(path.join(outDir, "report.json"), JSON.stringify(report, null, 2));

// Values pasted with quotes or stray spaces are a common cause of "Invalid username or password".
const clean = (v) => String(v ?? "").trim().replace(/^(["'])(.*)\1$/s, "$2");
const EMAIL = clean(process.env.ORBIT_EMAIL), PASSWORD = clean(process.env.ORBIT_PASSWORD).replace(/\r?\n$/, "");
let pw; try { pw = await import("playwright"); } catch { pw = createRequire(import.meta.url)("playwright"); }
const browser = await pw.chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });

const isLogin = (u) => /\/login(\?|$|\/)/.test(new URL(u).pathname + new URL(u).search);
async function login(page, origin) {
  if (report.loggedIn[origin]) return true;
  if (!EMAIL || !PASSWORD) { report.loggedIn[origin] = false; report.error = "login_missing"; return false; }
  await page.getByText("Login with credentials", { exact: true }).click({ timeout: 15000 }).catch(() => {});
  await page.locator('input[name="root.username"]').fill(EMAIL, { timeout: 15000 });
  await page.locator('input[name="root.password"]').fill(PASSWORD);
  await page.getByRole("button", { name: /^login$/i }).click();
  await page.waitForURL((u) => !isLogin(u.href), { timeout: 30000 }).catch(() => {});
  const ok = !isLogin(page.url());
  report.loggedIn[origin] = ok;
  if (!ok) report.error = (await page.locator("body").innerText().catch(() => "")).match(/(invalid|incorrect|wrong|verify|code|otp)[^\n]{0,80}/i)?.[0] || "login_failed";
  return ok;
}

for (const t of targets) {
  const r = { id: t.id, url: t.url, ok: false };
  const page = await ctx.newPage();
  try {
    await page.goto(t.url, { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
    if (isLogin(page.url())) {
      const origin = new URL(t.url).origin;
      if (report.loggedIn[origin] === false) { r.error = report.error; report.results.push(r); await page.close(); save(); continue; }
      if (!(await login(page, origin))) { r.error = report.error; report.results.push(r); await page.close(); save(); continue; }
      await page.goto(t.url, { waitUntil: "domcontentloaded", timeout: 45000 });
      await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => {});
    }
    await page.waitForTimeout(3500);
    if (isLogin(page.url())) throw new Error("still on the login page");
    const shot = path.join(outDir, `${t.id}.jpg`);
    await page.screenshot({ path: shot, type: "jpeg", quality: 82 });
    const text = (await page.locator("body").innerText().catch(() => "")).replace(/\s+\n/g, "\n").replace(/[ \t]+/g, " ").slice(0, 6000);
    fs.writeFileSync(path.join(outDir, `${t.id}.json`), JSON.stringify({ url: page.url(), title: await page.title(), text }, null, 2));
    Object.assign(r, { ok: true, shot, finalUrl: page.url() });
  } catch (e) { r.error = e.message.split("\n")[0]; }
  report.results.push(r); save(); await page.close();
}
report.finishedAt = new Date().toISOString(); save();
await browser.close();
console.log(JSON.stringify({ ok: report.results.filter((r) => r.ok).length, failed: report.results.filter((r) => !r.ok).length, error: report.error || null }));
