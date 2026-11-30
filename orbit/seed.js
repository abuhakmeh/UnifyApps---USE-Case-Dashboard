// Deterministic demo data so the prototype opens on a realistic, populated tenant.
import { rng, pick, round, scoreFraud, LINES, LOB_MEDIAN, WATCHLIST, POLICY_CATEGORIES } from "./domain.js";

const DAY = 86400000;
const FIRST = ["Ahmed", "Fatima", "Omar", "Layla", "Yousef", "Mariam", "Khalid", "Noura", "Rashid", "Aisha", "Daniel", "Priya", "Arjun", "Sofia", "Hassan", "Reem", "Tariq", "Huda", "Michael", "Elena", "Samir", "Lina", "Faisal", "Dana", "Ravi", "Grace", "Zayed", "Salma", "Karim", "Nadia"];
const LAST = ["Al Mansoori", "Haddad", "Rahman", "Al Suwaidi", "Nasser", "Khoury", "Al Hashimi", "Menon", "Fernandes", "Saleh", "Qureshi", "Al Marri", "Ibrahim", "Kapoor", "Costa", "Farouk", "Al Zaabi", "Thomas", "Bakr", "Yousif"];
const INCIDENTS = {
  Motor: ["Rear-end collision", "Windscreen damage", "Parking lot scrape", "Flood damage", "Theft of vehicle", "Side-impact collision"],
  Property: ["Water leak damage", "Fire in kitchen", "Burglary", "Storm damage to roof", "AC unit failure flood"],
  Health: ["Emergency admission", "Outpatient surgery", "Maternity", "Physiotherapy course", "Dental treatment"],
  Travel: ["Lost baggage", "Trip cancellation", "Medical abroad", "Flight delay"],
  Life: ["Death benefit", "Critical illness benefit", "Disability benefit"],
  Marine: ["Cargo water damage", "Hull damage", "Container loss"],
};
const PROVIDERS = {
  Motor: ["Al Futtaim Auto Care", "Speedline Auto Body", "Gulf Star Garage", "Emirates Motor Works", "Desert Line Repairs"],
  Property: ["HomeFix Services", "BuildRight Contracting", "Coastal Restoration"],
  Health: ["Mediclinic City", "Crescent Medical Centre", "Aster Day Surgery", "Cleveland Care Abu Dhabi"],
  Travel: ["Global Assist", "SkyCare Partners"],
  Life: ["—"],
  Marine: ["Jebel Ali Surveyors", "Oceanic Loss Adjusters"],
};
export const ADJUSTERS = ["S. Nair", "M. Al Ali", "J. Ortega", "H. Darwish", "K. Pillai"];
const CHANNELS = ["Mobile app", "Web portal", "Broker", "Call centre"];
const REGIONS = ["Dubai", "Abu Dhabi", "Sharjah", "Riyadh", "Doha"];

let seq = 24000;
export const nextClaimNo = (state) => `CLM-${(state?.claimSeq ? ++state.claimSeq : ++seq)}`;

/** A realistic claim submitted at `when`. A share of claims carries fraud indicators on purpose. */
export function makeClaim(r, when, state, opts = {}) {
  const line = opts.line || pick(r, ["Motor", "Motor", "Motor", "Health", "Health", "Property", "Travel", "Marine", "Life"]);
  const suspicious = opts.suspicious ?? r() < 0.16;
  const median = LOB_MEDIAN[line];
  let amount = Math.round(median * (0.25 + r() * 1.6) * (suspicious && r() < 0.6 ? 2.4 + r() * 2 : 1));
  if (suspicious && r() < 0.35) amount = Math.round(amount / 1000) * 1000 || 1000;
  else amount = Math.round(amount / 10) * 10 + 7;
  const name = opts.claimant || `${pick(r, FIRST)} ${pick(r, LAST)}`;
  const submittedAt = new Date(when);
  const reportLag = suspicious && r() < 0.4 ? 15 + Math.floor(r() * 25) : Math.floor(r() * 6);
  const incidentDate = new Date(+submittedAt - reportLag * DAY);
  const policyStart = new Date(+incidentDate - (suspicious && r() < 0.45 ? Math.floor(r() * 28) : 60 + Math.floor(r() * 900)) * DAY);
  const providers = PROVIDERS[line];
  const provider = suspicious && r() < 0.5 ? (line === "Health" ? "Crescent Medical Centre" : line === "Motor" ? pick(r, ["Speedline Auto Body", "Gulf Star Garage"]) : pick(r, providers)) : pick(r, providers.filter((p) => !WATCHLIST.includes(p)).length ? providers.filter((p) => !WATCHLIST.includes(p)) : providers);
  return {
    id: nextClaimNo(state),
    claimant: name,
    policyNo: `POL-${["MT", "PR", "HL", "TR", "LF", "MR"][LINES.indexOf(line)]}-${100000 + Math.floor(r() * 899999)}`,
    line,
    incident: pick(r, INCIDENTS[line]),
    amount,
    currency: "AED",
    channel: pick(r, CHANNELS),
    region: pick(r, REGIONS),
    provider: provider === "—" ? null : provider,
    payoutAccount: suspicious && r() < 0.35 ? pick(r, ["AE07 0331 2345 6789 0123 456", "AE46 0260 0010 1234 5678 901"]) : `AE${10 + Math.floor(r() * 89)} 0${Math.floor(r() * 999)} ${Math.floor(1e15 + r() * 9e15)}`,
    docIssues: suspicious && r() < 0.35,
    policyStart: policyStart.toISOString().slice(0, 10),
    incidentDate: incidentDate.toISOString().slice(0, 10),
    submittedAt: submittedAt.toISOString(),
    documents: 1 + Math.floor(r() * 5),
    status: "New",
    adjuster: null,
    risk: null,
    notes: [],
    history: [{ ts: submittedAt.toISOString(), status: "New", by: opts.by || "Intake (" + pick(r, CHANNELS) + ")" }],
  };
}

function seedClaims(r, state) {
  const today = Date.now();
  const claims = [];
  const repeaters = ["Tariq Bakr", "Huda Farouk", "Samir Qureshi"];
  for (let d = 84; d >= 0; d--) {
    const n = Math.max(0, Math.round(1.2 + (84 - d) / 40 + r() * 2.2));
    for (let i = 0; i < n; i++) {
      const when = today - d * DAY - Math.floor(r() * DAY * 0.9);
      const claimant = r() < 0.05 ? pick(r, repeaters) : undefined;
      claims.push(makeClaim(r, when, state, { claimant, suspicious: claimant ? true : undefined, by: "Intake" }));
    }
  }
  // Score and settle history: older claims are resolved, recent ones still in flight.
  for (const c of claims) {
    c.risk = scoreFraud(c, claims);
    const age = (today - new Date(c.submittedAt)) / DAY;
    const t = (days) => new Date(+new Date(c.submittedAt) + days * DAY).toISOString();
    c.adjuster = pick(r, ADJUSTERS);
    if (age > 14) {
      if (c.risk.score >= 70) {
        const confirmed = r() < 0.72;
        c.status = confirmed ? "Rejected" : "Paid";
        c.fraudOutcome = confirmed ? "confirmed" : "cleared";
        c.decidedBy = "human";
        c.history.push({ ts: t(1), status: "Investigating", by: "Fraud Detection Agent" }, { ts: t(8), status: c.status, by: c.adjuster });
      } else {
        c.status = r() < 0.9 ? "Paid" : "Rejected";
        c.decidedBy = c.amount < 50000 && c.risk.score < 40 ? "agent" : "human";
        c.history.push({ ts: t(0.1), status: "Triage", by: "Claims Intake Agent" }, { ts: t(c.decidedBy === "agent" ? 0.2 : 5), status: c.status === "Paid" ? "Approved" : "Rejected", by: c.decidedBy === "agent" ? "Adjudication Agent" : c.adjuster });
        if (c.status === "Paid") c.history.push({ ts: t(c.decidedBy === "agent" ? 1 : 7), status: "Paid", by: "Payments" });
      }
    } else if (age > 1.5) {
      c.status = c.risk.score >= 70 ? "Investigating" : c.amount > 50000 ? "Pending approval" : r() < 0.5 ? "Approved" : "Triage";
      if (c.status === "Approved") c.decidedBy = "agent";
      c.history.push({ ts: t(0.1), status: c.status === "Investigating" ? "Investigating" : "Triage", by: "Claims Intake Agent" });
      if (c.status !== "Triage" && c.status !== "Investigating") c.history.push({ ts: t(0.3), status: c.status, by: "Adjudication Agent" });
    } else {
      c.risk = null; // fresh claims wait for the intake workflow
      c.adjuster = null;
    }
  }
  return claims;
}

function seedGovernance(r) {
  const subs = ["sub-core-prod", "sub-data-prod", "sub-apps-dev"];
  const types = ["Storage Account", "Key Vault", "Virtual Machine", "SQL Database", "AKS Cluster", "Function App", "App Service", "Cosmos DB"];
  const names = { "Storage Account": "st", "Key Vault": "kv", "Virtual Machine": "vm", "SQL Database": "sql", "AKS Cluster": "aks", "Function App": "func", "App Service": "app", "Cosmos DB": "cosmos" };
  const workloads = ["claims", "policy", "payments", "fraud", "funds", "crm", "datalake", "portal"];
  const resources = [];
  let i = 0;
  for (const w of workloads) for (const t of types) {
    if (r() < 0.45) continue;
    const env = r() < 0.7 ? "prod" : "dev";
    const bad = r() < 0.14;
    resources.push({
      id: `res-${++i}`,
      name: `${names[t]}-${w}-${env}-${String(i).padStart(2, "0")}`,
      type: t,
      subscription: env === "prod" ? (["datalake", "funds", "fraud"].includes(w) ? subs[1] : subs[0]) : subs[2],
      env,
      region: bad && r() < 0.3 ? "West Europe" : pick(r, ["UAE North", "UAE North", "UAE Central"]),
      tags: { owner: bad && r() < 0.4 ? "" : `${w}-team`, costCenter: `CC-${100 + workloads.indexOf(w)}`, dataClass: ["claims", "fraud", "payments", "policy"].includes(w) ? "Confidential" : "Internal" },
      config: {
        encryptionAtRest: !(bad && r() < 0.3), minTls: bad && r() < 0.3 ? "1.0" : "1.2", publicAccess: bad && r() < 0.35,
        diagnostics: !(bad && r() < 0.4), purgeProtection: !(bad && r() < 0.5), mfa: true, backup: !(bad && r() < 0.3), privateEndpoint: !(bad && r() < 0.35),
      },
    });
  }
  const P = (id, name, category, effect, severity, appliesTo) => ({ id, name, category, effect, severity, appliesTo, enabled: true });
  const policies = [
    P("pol-encrypt-rest", "Encryption at rest required", "Data Protection", "Deny", "High", ["Storage Account", "SQL Database", "Cosmos DB", "Virtual Machine"]),
    P("pol-tls12", "Minimum TLS 1.2", "Network Security", "Remediate", "High", ["Storage Account", "App Service", "Function App", "SQL Database"]),
    P("pol-no-public", "No public network access to data stores", "Network Security", "Remediate", "High", ["Storage Account", "SQL Database", "Cosmos DB", "Key Vault"]),
    P("pol-private-endpoint", "Private endpoints for PaaS data services", "Network Security", "Audit", "Medium", ["Storage Account", "SQL Database", "Cosmos DB", "Key Vault"]),
    P("pol-diag-logs", "Diagnostic logs sent to Log Analytics", "Monitoring & Alerts", "Remediate", "Medium"),
    P("pol-tags", "Required tags: owner, costCenter, dataClass", "Policy & Guardrails", "Remediate", "Low"),
    P("pol-kv-purge", "Key Vault purge protection on", "Data Protection", "Remediate", "High", ["Key Vault"]),
    P("pol-mfa", "MFA enforced for privileged roles", "Identity & Access", "Deny", "High"),
    P("pol-region", "Data residency: UAE regions only", "Audit & Compliance", "Deny", "High"),
    P("pol-backup", "Backups enabled with 7-year retention", "Audit & Compliance", "Remediate", "Medium", ["SQL Database", "Cosmos DB", "Virtual Machine", "Storage Account"]),
  ];
  const identities = [
    ["svc-claims-ingest", "Service principal", "Contributor", 2], ["svc-fraud-model", "Service principal", "Reader", 1], ["a.rahman@corp", "User", "Owner", 3],
    ["m.khoury@corp", "User", "Contributor", 96], ["ext.vendor-01@partner", "Guest", "Contributor", 141], ["svc-legacy-etl", "Service principal", "Owner", 212],
    ["r.menon@corp", "User", "Security Reader", 5], ["n.almarri@corp", "User", "User Access Administrator", 58], ["svc-funds-pricing", "Managed identity", "Reader", 0],
  ].map(([name, kind, role, lastSignInDays], k) => ({ id: `idn-${k + 1}`, name, kind, role, lastSignInDays, active: true }));
  return { resources, policies, identities, categories: POLICY_CATEGORIES };
}

function seedFunds(r) {
  const days = 400;
  const nav = [];
  let quota = 1.12, cdi = 1000, imab = 1000, aum = 248e6, investors = 2050;
  const flows = [], inv = [];
  const end = new Date(); end.setUTCHours(0, 0, 0, 0);
  for (let d = days; d >= 0; d--) {
    const date = new Date(+end - d * DAY);
    if ([0, 6].includes(date.getUTCDay())) continue;
    const ret = 0.0004 + (r() - 0.485) * 0.0062;
    quota *= 1 + ret;
    cdi *= 1.1065 ** (1 / 252);
    imab *= 1 + 0.00036 + (r() - 0.5) * 0.0042;
    const net = Math.round(((r() - 0.38) * 9e6 + (r() < 0.04 ? 28e6 : 0) - (r() < 0.03 ? 22e6 : 0)) / 1000) * 1000;
    aum = aum * (1 + ret) + net;
    investors += Math.round((net / 1e6) * 0.8 + (r() - 0.45) * 2);
    const iso = date.toISOString().slice(0, 10);
    nav.push({ date: iso, quota: round(quota, 6), cdi: round(cdi, 4), imab: round(imab, 4), aum: Math.round(aum) });
    flows.push({ date: iso, inflow: Math.max(0, net), outflow: Math.min(0, net), net });
    inv.push({ date: iso, count: investors });
  }
  return {
    name: "Orbit Crédito Estratégico FIC FIM",
    currency: "BRL",
    cdiAnnual: 10.65,
    nav, flows, investors: inv,
    allocation: [
      { key: "gov", label: "Government bonds", pct: 45.2 },
      { key: "credit", label: "Private credit", pct: 28.7 },
      { key: "funds", label: "Investment funds", pct: 12.3 },
      { key: "equity", label: "Equities", pct: 8.6 },
      { key: "cash", label: "Cash & equivalents", pct: 5.2 },
    ],
    indexers: [
      { label: "CDI", pct: 38.6 }, { label: "IPCA", pct: 27.4 }, { label: "IMA-B", pct: 15.2 },
      { label: "IBOVESPA", pct: 8.6 }, { label: "Pre-fixed", pct: 6.1 }, { label: "Other", pct: 4.1 },
    ],
    holdings: [
      { asset: "NTN-B 2035", cls: "Government bonds", weight: 14.2, ret90: 12.45 },
      { asset: "LTN 2027", cls: "Government bonds", weight: 11.8, ret90: 3.1 },
      { asset: "Debênture Eletro 2031", cls: "Private credit", weight: 7.4, ret90: 3.21 },
      { asset: "CRI Logística Sul", cls: "Private credit", weight: 5.9, ret90: 2.8 },
      { asset: "FIDC Recebíveis Varejo", cls: "Investment funds", weight: 6.1, ret90: 2.6 },
      { asset: "Ibovespa basket", cls: "Equities", weight: 8.6, ret90: 5.4 },
    ],
    limits: { var95: 2.5, maxDrawdown: -3, singleIssuer: 15, liquidity1d: 5 },
  };
}

export function seed() {
  const r = rng(20261130);
  const state = { version: 1, claimSeq: 24000, seededAt: new Date().toISOString() };
  state.claims = seedClaims(r, state);
  state.governance = seedGovernance(r);
  state.funds = seedFunds(r);
  state.runs = [];
  state.approvals = [];
  state.alerts = [];
  state.notifications = [];
  state.audit = [];
  state.documents = [
    { id: "doc-1", name: "Claims Operations Summary Q3.xlsx", kind: "xlsx", size: 24_310, ts: new Date(Date.now() - 5 * DAY).toISOString(), by: "Report Agent", summary: "Volumes, leakage and SLA by line of business." },
    { id: "doc-2", name: "Fraud Model Calibration.pdf", kind: "pdf", size: 842_000, ts: new Date(Date.now() - 3 * DAY).toISOString(), by: "Analysis Agent", summary: "Signal weights and precision on the last 90 days." },
    { id: "doc-3", name: "Compliance Brief — Data Residency.pdf", kind: "pdf", size: 412_000, ts: new Date(Date.now() - 1 * DAY).toISOString(), by: "Compliance Agent", summary: "UAE data residency controls and evidence." },
  ];
  state.settings = { simulation: true, simulationSeconds: 75, autoApproveLimit: 50000, highRiskThreshold: 70, humanApprovalForProdRemediation: true };
  state.automations = [
    { id: "auto-claim-triage", name: "New claim → intake & triage", trigger: { type: "event", event: "claim.created" }, workflowId: "claim_intake_triage", enabled: true, runs: 0, lastRun: null, description: "Every new claim is scored for fraud, checked for coverage and routed in seconds." },
    { id: "auto-fraud-case", name: "High-risk claim → fraud investigation", trigger: { type: "event", event: "claim.flagged" }, workflowId: "fraud_investigation", enabled: true, runs: 0, lastRun: null, description: "When triage flags a claim, the Fraud Detection Agent builds the case file." },
    { id: "auto-policy-scan", name: "Hourly governance policy scan", trigger: { type: "schedule", everyMinutes: 60 }, workflowId: "governance_policy_scan", enabled: true, runs: 0, lastRun: null, description: "Scans every resource against the guardrail policies and remediates drift." },
    { id: "auto-access-review", name: "Weekly privileged access review", trigger: { type: "schedule", everyMinutes: 10080 }, workflowId: "access_review", enabled: true, runs: 0, lastRun: null, description: "Finds stale privileged identities and asks an owner before revoking them." },
    { id: "auto-fund-close", name: "Daily fund close", trigger: { type: "schedule", everyMinutes: 1440 }, workflowId: "fund_daily_close", enabled: true, runs: 0, lastRun: null, description: "Books the day's NAV, recomputes risk and checks the mandate limits." },
    { id: "auto-limit-brief", name: "Risk limit breach → executive brief", trigger: { type: "event", event: "fund.limit_breach" }, workflowId: "executive_brief", enabled: true, runs: 0, lastRun: null, description: "A breached limit produces an executive brief for the risk committee." },
    { id: "auto-weekly-brief", name: "Monday executive brief", trigger: { type: "schedule", everyMinutes: 10080 }, workflowId: "executive_brief", enabled: false, runs: 0, lastRun: null, description: "A cross-domain brief: claims, fraud, governance and funds." },
  ];
  state.agentStats = {};
  return state;
}
