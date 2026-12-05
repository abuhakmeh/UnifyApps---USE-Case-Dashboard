// Verification queue + duplicate detection. Nothing here writes to the database.
export const VERIFY = ["needs_signin", "needs_screenshot", "ready"];

export const isOrbitLink = (url) => { try { return /(^|\.)unifyapps\.com$/i.test(new URL(url).hostname); } catch { return false; } };

// The Orbit app ID identifies a demo whatever the URL looks like:
// /agent-api/preview/b/app-1a00f905bedf/main, /p/0/apps/app-1a00f905bedf, ?appId=app-1a00f905bedf …
export function appIdOf(url) {
  let u; try { u = new URL(/^https?:\/\//i.test(String(url).trim()) ? String(url).trim() : `https://${String(url).trim()}`); } catch { return null; }
  for (const k of ["appId", "app_id", "applicationId", "app"]) {
    const v = u.searchParams.get(k); if (v && /^(app-)?[a-z0-9]{8,}$/i.test(v)) return (v.toLowerCase().startsWith("app-") ? v : `app-${v}`).toLowerCase();
  }
  const m = decodeURIComponent(u.pathname + u.hash).match(/(?:^|[/#=])(app-[a-z0-9]{8,})(?=$|[/?#&])/i);
  return m ? m[1].toLowerCase() : null;
}

// Key used to spot the same demo: Orbit app ID when there is one, else host + path.
export function linkKey(url) {
  const id = appIdOf(url); if (id) return `app:${id}`;
  try { const u = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`); return `url:${u.hostname.replace(/^www\./, "").toLowerCase()}${u.pathname.replace(/\/+$/, "").toLowerCase()}`; } catch { return null; }
}

export const findDuplicate = (items, url, exceptId) => { const k = linkKey(url); return k ? items.find((u) => u.id !== exceptId && linkKey(u.url || "") === k) || null : null; };

// Stored status wins; older records without one are read (never rewritten) from what they have.
export const verificationOf = (uc) => (VERIFY.includes(uc.verification) ? uc.verification : uc.screenshot ? "ready" : isOrbitLink(uc.url || "") ? "needs_signin" : "needs_screenshot");
export const isLive = (uc) => uc.status === "ready" && verificationOf(uc) === "ready";
export const initialVerification = ({ url, screenshot }) => (screenshot ? "ready" : isOrbitLink(url) ? "needs_signin" : "needs_screenshot");

// Demo credentials must never be saved: refuse text that looks like a password or token.
export const looksLikeSecret = (s) => /\b(pass(word|wd|code)?|pwd|otp|secret|token|api[_ -]?key)\s*[:=]\s*\S+/i.test(String(s || ""));

export const isSlackLink = (s) => /^https:\/\/[a-z0-9-]+\.slack\.com\//i.test(String(s || "").trim());

// THE verification queue. The Showcase badge, its status breakdown and the Control Tower list all use
// this one function, so they always describe the same records.
// Rule: every record that is not Ready, whatever its agents are doing (queued, running, finished or failed),
// except the sample "Example" records, which are illustrations rather than demos to verify.
export const pendingQueue = (items) => items.filter((u) => !u.example && verificationOf(u) !== "ready");
export const queueBreakdown = (queue) => VERIFY.filter((v) => v !== "ready").map((v) => ({ status: v, count: queue.filter((u) => verificationOf(u) === v).length }));
