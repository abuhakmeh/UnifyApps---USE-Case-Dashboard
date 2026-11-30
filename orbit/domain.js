// Domain logic shared by the seed, the tools and the agents: the fraud model, the governance
// policy evaluator and the fund analytics. Everything here is deterministic and explainable,
// so every score in the UI can be traced back to the signals that produced it.

// ---------------- seeded randomness ----------------
export function rng(seed = 42) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
export const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const DAY = 86400000;
export const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / DAY);

// ---------------- claims & fraud ----------------
export const LINES = ["Motor", "Property", "Health", "Travel", "Life", "Marine"];
export const LOB_MEDIAN = { Motor: 9000, Property: 42000, Health: 6500, Travel: 2500, Life: 120000, Marine: 65000 };
export const CLAIM_STATUSES = ["New", "Triage", "Investigating", "Pending approval", "Approved", "Rejected", "Paid"];
export const OPEN_STATUSES = ["New", "Triage", "Investigating", "Pending approval"];

export const FRAUD_SIGNALS = {
  early_claim: { label: "Claim within 30 days of policy start", weight: 22 },
  high_amount: { label: "Amount over 3x the line-of-business median", weight: 18 },
  shared_bank: { label: "Payout account shared with another claimant", weight: 26 },
  repeat_claimant: { label: "3 or more claims in 12 months", weight: 16 },
  late_report: { label: "Reported more than 14 days after the incident", weight: 10 },
  watchlist_provider: { label: "Repair shop or provider on the watchlist", weight: 20 },
  doc_mismatch: { label: "Documents inconsistent with the incident", weight: 18 },
  round_amount: { label: "Suspiciously round claim amount", weight: 6 },
};

export const WATCHLIST = ["Speedline Auto Body", "Crescent Medical Centre", "Gulf Star Garage"];

/** Score one claim against the portfolio. Returns 0-100 plus the signals that fired. */
export function scoreFraud(claim, all = []) {
  const fired = [];
  if (claim.policyStart && daysBetween(claim.policyStart, claim.incidentDate) <= 30) fired.push("early_claim");
  if (claim.amount > 3 * (LOB_MEDIAN[claim.line] || 10000)) fired.push("high_amount");
  if (claim.payoutAccount && all.some((c) => c.id !== claim.id && c.payoutAccount === claim.payoutAccount && c.claimant !== claim.claimant)) fired.push("shared_bank");
  const yearAgo = new Date(new Date(claim.submittedAt) - 365 * DAY);
  if (all.filter((c) => c.claimant === claim.claimant && new Date(c.submittedAt) >= yearAgo).length >= 3) fired.push("repeat_claimant");
  if (daysBetween(claim.incidentDate, claim.submittedAt) > 14) fired.push("late_report");
  if (claim.provider && WATCHLIST.includes(claim.provider)) fired.push("watchlist_provider");
  if (claim.docIssues) fired.push("doc_mismatch");
  if (claim.amount >= 5000 && claim.amount % 1000 === 0) fired.push("round_amount");
  const raw = fired.reduce((s, k) => s + FRAUD_SIGNALS[k].weight, 0);
  // Base risk from channel, then squashed into 0-100 so many weak signals don't exceed one strong case.
  const base = claim.channel === "Broker" ? 6 : claim.channel === "Mobile app" ? 4 : 8;
  const score = Math.min(99, Math.round(100 * (1 - Math.exp(-(raw + base) / 55))));
  return { score, band: score >= 70 ? "High" : score >= 40 ? "Medium" : "Low", signals: fired.map((k) => ({ key: k, ...FRAUD_SIGNALS[k] })) };
}

export function slaDays(claim, today = new Date()) {
  const target = { Motor: 10, Property: 21, Health: 7, Travel: 7, Life: 30, Marine: 30 }[claim.line] || 14;
  return target - daysBetween(claim.submittedAt, today);
}

export function claimsAnalytics(claims, today = new Date()) {
  const weeks = 12;
  const start = new Date(today - weeks * 7 * DAY);
  const weekly = Array.from({ length: weeks }, (_, i) => {
    const from = new Date(+start + i * 7 * DAY), to = new Date(+from + 7 * DAY);
    const inW = claims.filter((c) => new Date(c.submittedAt) >= from && new Date(c.submittedAt) < to);
    return { week: from.toISOString().slice(0, 10), received: inW.length, flagged: inW.filter((c) => c.risk?.score >= 70).length };
  });
  const byLine = LINES.map((l) => {
    const xs = claims.filter((c) => c.line === l);
    return { line: l, count: xs.length, amount: Math.round(xs.reduce((s, c) => s + c.amount, 0)), avgRisk: xs.length ? Math.round(xs.reduce((s, c) => s + (c.risk?.score || 0), 0) / xs.length) : 0 };
  });
  const open = claims.filter((c) => OPEN_STATUSES.includes(c.status));
  const scored = claims.filter((c) => c.risk);
  const high = scored.filter((c) => c.risk.score >= 70);
  const confirmed = claims.filter((c) => c.fraudOutcome === "confirmed");
  const closedFraudReview = claims.filter((c) => c.fraudOutcome);
  const signalCounts = Object.entries(FRAUD_SIGNALS).map(([k, v]) => ({ key: k, label: v.label, count: scored.filter((c) => c.risk.signals.some((s) => s.key === k)).length })).sort((a, b) => b.count - a.count);
  const byStatus = CLAIM_STATUSES.map((s) => ({ status: s, count: claims.filter((c) => c.status === s).length }));
  const autoDecided = claims.filter((c) => c.decidedBy === "agent").length;
  const decided = claims.filter((c) => ["Approved", "Rejected", "Paid"].includes(c.status)).length;
  return {
    total: claims.length,
    open: open.length,
    openAmount: Math.round(open.reduce((s, c) => s + c.amount, 0)),
    avgRisk: scored.length ? Math.round(scored.reduce((s, c) => s + c.risk.score, 0) / scored.length) : 0,
    highRisk: high.length,
    highRiskPct: scored.length ? round((100 * high.length) / scored.length, 1) : 0,
    confirmedFraud: confirmed.length,
    precisionPct: closedFraudReview.length ? round((100 * confirmed.length) / closedFraudReview.length, 1) : 0,
    savedAmount: Math.round(confirmed.reduce((s, c) => s + c.amount, 0)),
    straightThroughPct: decided ? round((100 * autoDecided) / decided, 1) : 0,
    slaBreaches: open.filter((c) => slaDays(c, today) < 0).length,
    weekly, byLine, byStatus, signalCounts,
  };
}

// ---------------- governance ----------------
export const POLICY_CATEGORIES = ["Identity & Access", "Data Protection", "Network Security", "Monitoring & Alerts", "Audit & Compliance", "Policy & Guardrails"];

/** Evaluate one resource against one policy. Returns null when the policy doesn't apply. */
export function evaluatePolicy(policy, r) {
  if (policy.appliesTo && !policy.appliesTo.includes(r.type)) return null;
  const c = r.config || {};
  const ok = {
    "pol-encrypt-rest": () => c.encryptionAtRest !== false,
    "pol-tls12": () => (c.minTls || "1.2") >= "1.2",
    "pol-no-public": () => !c.publicAccess,
    "pol-diag-logs": () => c.diagnostics !== false,
    "pol-tags": () => ["owner", "costCenter", "dataClass"].every((t) => r.tags?.[t]),
    "pol-kv-purge": () => c.purgeProtection !== false,
    "pol-mfa": () => c.mfa !== false,
    "pol-region": () => ["UAE North", "UAE Central"].includes(r.region),
    "pol-backup": () => c.backup !== false,
    "pol-private-endpoint": () => c.privateEndpoint !== false,
  }[policy.id];
  return ok ? ok() : true;
}

export function governanceStatus(g) {
  const evals = [];
  for (const p of g.policies.filter((p) => p.enabled)) for (const r of g.resources) {
    const res = evaluatePolicy(p, r);
    if (res !== null) evals.push({ policy: p, resource: r, compliant: res });
  }
  const byCategory = POLICY_CATEGORIES.map((cat) => {
    const xs = evals.filter((e) => e.policy.category === cat);
    return { category: cat, checks: xs.length, compliant: xs.filter((e) => e.compliant).length, pct: xs.length ? round((100 * xs.filter((e) => e.compliant).length) / xs.length, 1) : 100 };
  });
  const findings = evals.filter((e) => !e.compliant).map((e) => ({ policyId: e.policy.id, policy: e.policy.name, effect: e.policy.effect, severity: e.policy.severity, resourceId: e.resource.id, resource: e.resource.name, type: e.resource.type, env: e.resource.env }));
  const pct = evals.length ? round((100 * evals.filter((e) => e.compliant).length) / evals.length, 1) : 100;
  const sevW = { High: 6, Medium: 3, Low: 1 };
  const secureScore = Math.max(0, Math.round(100 - findings.reduce((s, f) => s + (sevW[f.severity] || 1), 0) * 100 / Math.max(1, evals.length * 2)));
  return { policyCompliancePct: pct, secureScore, checks: evals.length, findings, byCategory, resources: g.resources.length, healthyResources: g.resources.filter((r) => !findings.some((f) => f.resourceId === r.id)).length };
}

// ---------------- funds ----------------
export function fundAnalytics(f, days = 90) {
  const nav = f.nav.slice(-days - 1);
  const first = nav[0], last = nav.at(-1);
  const rets = nav.slice(1).map((p, i) => p.quota / nav[i].quota - 1);
  const mean = rets.reduce((s, x) => s + x, 0) / rets.length;
  const sd = Math.sqrt(rets.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, rets.length - 1));
  const cdiDaily = (1 + f.cdiAnnual / 100) ** (1 / 252) - 1;
  const sorted = [...rets].sort((a, b) => a - b);
  let peak = -Infinity, mdd = 0;
  for (const p of nav) { peak = Math.max(peak, p.quota); mdd = Math.min(mdd, p.quota / peak - 1); }
  const bench = nav.slice(1).map((p, i) => p.imab / nav[i].imab - 1);
  const bMean = bench.reduce((s, x) => s + x, 0) / bench.length;
  const cov = rets.reduce((s, x, i) => s + (x - mean) * (bench[i] - bMean), 0) / Math.max(1, rets.length - 1);
  const bVar = bench.reduce((s, x) => s + (x - bMean) ** 2, 0) / Math.max(1, bench.length - 1);
  const te = Math.sqrt(rets.reduce((s, x, i) => s + (x - bench[i] - (mean - bMean)) ** 2, 0) / Math.max(1, rets.length - 1));
  const flows = f.flows.slice(-days);
  const inflow = flows.reduce((s, x) => s + Math.max(0, x.net), 0);
  const outflow = flows.reduce((s, x) => s + Math.min(0, x.net), 0);
  const fundRet = last.quota / first.quota - 1;
  return {
    aum: last.aum, aumChangePct: round(100 * (last.aum / first.aum - 1), 2),
    quota: last.quota, returnPct: round(100 * fundRet, 2),
    cdiPct: round(100 * (last.cdi / first.cdi - 1), 2), imabPct: round(100 * (last.imab / first.imab - 1), 2),
    pctOfCdi: round((100 * fundRet) / (last.cdi / first.cdi - 1), 1),
    investors: f.investors.at(-1).count, investorsChange: f.investors.at(-1).count - (f.investors.at(-days - 1) || f.investors[0]).count,
    exposurePct: round(100 - f.allocation.find((a) => a.key === "cash").pct, 2),
    risk: {
      volatility: round(100 * sd * Math.sqrt(252), 2),
      var95: round(-100 * sorted[Math.floor(0.05 * sorted.length)] * Math.sqrt(10), 2),
      sharpe: round(((mean - cdiDaily) / (sd || 1)) * Math.sqrt(252), 2),
      maxDrawdown: round(100 * mdd, 2),
      beta: round(cov / (bVar || 1), 2),
      trackingError: round(100 * te * Math.sqrt(252), 2),
    },
    limits: f.limits,
    netFlow: Math.round(inflow + outflow), inflow: Math.round(inflow), outflow: Math.round(outflow),
    series: nav.map((p) => ({ date: p.date, aum: p.aum, fund: round(100 * (p.quota / first.quota - 1), 3), cdi: round(100 * (p.cdi / first.cdi - 1), 3), imab: round(100 * (p.imab / first.imab - 1), 3) })),
    flows, allocation: f.allocation, indexers: f.indexers, holdings: f.holdings, asOf: last.date,
  };
}
