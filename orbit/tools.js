// The tool registry: one definition per capability, shared by the MCP server, the agents,
// the workflow engine and the REST API. Each tool declares a JSON Schema, whether it only
// reads, and a run(args, ctx) handler. Agents may only call the tools their role allows.
import { db, id, now } from "./store.js";
import { rng, round, scoreFraud, slaDays, claimsAnalytics, governanceStatus, evaluatePolicy, fundAnalytics, LINES, LOB_MEDIAN, CLAIM_STATUSES } from "./domain.js";
import { makeClaim } from "./seed.js";

export const hooks = { engine: null }; // set by engine.js (avoids a circular import)

const S = (properties = {}, required = []) => ({ type: "object", properties, required, additionalProperties: false });
const str = (description, extra = {}) => ({ type: "string", description, ...extra });
const num = (description, extra = {}) => ({ type: "number", description, ...extra });
const bool = (description) => ({ type: "boolean", description });

class ToolError extends Error {}
const must = (cond, msg) => { if (!cond) throw new ToolError(msg); };
const st = () => db.state;
const claimView = (c) => c && ({ ...c, slaDaysLeft: ["Approved", "Rejected", "Paid"].includes(c.status) ? null : slaDays(c), payoutAccount: c.payoutAccount ? `•••• ${c.payoutAccount.slice(-4)}` : null });
const findClaim = (cid) => { const c = st().claims.find((x) => x.id.toLowerCase() === String(cid).toLowerCase()); must(c, `No claim ${cid}`); return c; };

function setStatus(c, status, by, note) {
  must(CLAIM_STATUSES.includes(status), `Unknown status ${status}. Use one of: ${CLAIM_STATUSES.join(", ")}`);
  c.status = status;
  c.history.push({ ts: now(), status, by, note });
  if (note) c.notes.push({ ts: now(), by, text: note });
  db.save();
  db.emit("claim.updated", { claimId: c.id, status });
}

const T = [];
const tool = (def) => T.push(def);

// ======================= Claims =======================
tool({
  name: "claims_list", title: "List claims", domain: "claims", readOnly: true,
  description: "List insurance claims in the queue, newest first. Filter by status, line of business, minimum fraud risk score or free text (claimant, claim id, incident, provider).",
  inputSchema: S({ status: str("Claim status", { enum: CLAIM_STATUSES }), line: str("Line of business", { enum: LINES }), minRisk: num("Minimum fraud risk score 0-100"), q: str("Free-text search"), limit: num("Max results (default 25, max 200)") }),
  run: ({ status, line, minRisk, q, limit = 25 }) => {
    let xs = [...st().claims].reverse();
    if (status) xs = xs.filter((c) => c.status === status);
    if (line) xs = xs.filter((c) => c.line === line);
    if (minRisk != null) xs = xs.filter((c) => (c.risk?.score ?? -1) >= minRisk);
    if (q) { const k = q.toLowerCase(); xs = xs.filter((c) => [c.id, c.claimant, c.incident, c.provider, c.policyNo].some((v) => v?.toLowerCase().includes(k))); }
    return { total: xs.length, claims: xs.slice(0, Math.min(200, limit)).map((c) => ({ id: c.id, claimant: c.claimant, line: c.line, incident: c.incident, amount: c.amount, currency: c.currency, status: c.status, risk: c.risk?.score ?? null, band: c.risk?.band ?? null, adjuster: c.adjuster, submittedAt: c.submittedAt, slaDaysLeft: claimView(c).slaDaysLeft })) };
  },
});
tool({
  name: "claim_get", title: "Get claim", domain: "claims", readOnly: true,
  description: "Full record of one claim: policy, incident, amount, fraud risk with the signals that fired, status history and notes.",
  inputSchema: S({ id: str("Claim id, e.g. CLM-24117") }, ["id"]),
  run: ({ id: cid }) => claimView(findClaim(cid)),
});
tool({
  name: "claim_create", title: "Submit claim (FNOL)", domain: "claims",
  description: "Register a new claim (first notice of loss). Starts the automated intake & triage workflow when that automation is on.",
  inputSchema: S({
    claimant: str("Claimant full name"), line: str("Line of business", { enum: LINES }), incident: str("What happened"), amount: num("Claimed amount in AED"),
    incidentDate: str("Incident date YYYY-MM-DD (default today)"), policyStart: str("Policy start date YYYY-MM-DD"), provider: str("Repair shop / hospital / provider"), channel: str("Channel", { enum: ["Mobile app", "Web portal", "Broker", "Call centre"] }),
  }, ["claimant", "line", "incident", "amount"]),
  run: (a, ctx) => {
    must(a.amount > 0 && a.amount < 50_000_000, "Amount must be between 0 and 50,000,000");
    const r = rng(Date.now() % 1e9);
    const c = makeClaim(r, Date.now(), st(), { line: a.line, claimant: a.claimant.trim(), suspicious: false, by: ctx.actor });
    Object.assign(c, { incident: a.incident, amount: Math.round(a.amount), channel: a.channel || c.channel });
    if (a.incidentDate) c.incidentDate = a.incidentDate;
    if (a.policyStart) c.policyStart = a.policyStart;
    if (a.provider !== undefined) c.provider = a.provider || null;
    st().claims.push(c);
    db.save();
    db.emit("claim.created", { claimId: c.id, input: { claimId: c.id } });
    return claimView(c);
  },
});
tool({
  name: "claim_score_fraud", title: "Score fraud risk", domain: "claims",
  description: "Run the fraud model on a claim and store the result: score 0-100, band (Low/Medium/High) and the signals that fired with their weights.",
  inputSchema: S({ id: str("Claim id") }, ["id"]),
  run: ({ id: cid }) => {
    const c = findClaim(cid);
    c.risk = scoreFraud(c, st().claims);
    db.save();
    db.emit("claim.updated", { claimId: c.id });
    return { id: c.id, ...c.risk };
  },
});
tool({
  name: "claim_check_coverage", title: "Check policy coverage", domain: "claims", readOnly: true,
  description: "Check that the policy was in force on the incident date and the amount is within the line-of-business limit.",
  inputSchema: S({ id: str("Claim id") }, ["id"]),
  run: ({ id: cid }) => {
    const c = findClaim(cid);
    const limit = LOB_MEDIAN[c.line] * 12;
    const reasons = [];
    const inForce = c.policyStart <= c.incidentDate;
    if (!inForce) reasons.push("Incident happened before the policy start date");
    if (c.amount > limit) reasons.push(`Amount above the ${c.line} limit of AED ${limit.toLocaleString("en")}`);
    return { id: c.id, covered: inForce, withinLimit: c.amount <= limit, payable: Math.min(c.amount, limit), limit, reasons };
  },
});
tool({
  name: "claims_related", title: "Find related claims", domain: "claims", readOnly: true,
  description: "Link analysis for one claim: other claims with the same claimant, the same payout account or the same provider.",
  inputSchema: S({ id: str("Claim id") }, ["id"]),
  run: ({ id: cid }) => {
    const c = findClaim(cid);
    const others = st().claims.filter((x) => x.id !== c.id);
    const brief = (x) => ({ id: x.id, claimant: x.claimant, amount: x.amount, status: x.status, risk: x.risk?.score ?? null, submittedAt: x.submittedAt.slice(0, 10) });
    return {
      id: c.id,
      sameClaimant: others.filter((x) => x.claimant === c.claimant).map(brief),
      sharedPayoutAccount: c.payoutAccount ? others.filter((x) => x.payoutAccount === c.payoutAccount && x.claimant !== c.claimant).map(brief) : [],
      sameProvider: c.provider ? others.filter((x) => x.provider === c.provider).slice(-8).map(brief) : [],
    };
  },
});
tool({
  name: "claim_update_status", title: "Update claim status", domain: "claims",
  description: "Move a claim to a new status (New, Triage, Investigating, Pending approval, Approved, Rejected, Paid) with an optional note.",
  inputSchema: S({ id: str("Claim id"), status: str("New status", { enum: CLAIM_STATUSES }), note: str("Reason or note") }, ["id", "status"]),
  run: ({ id: cid, status, note }, ctx) => {
    const c = findClaim(cid);
    setStatus(c, status, ctx.actor, note);
    if (["Approved", "Rejected"].includes(status)) c.decidedBy = ctx.kind === "agent" ? "agent" : "human";
    if (c.risk?.score >= 70 && ["Rejected", "Paid", "Approved"].includes(status) && !c.fraudOutcome) c.fraudOutcome = status === "Rejected" ? "confirmed" : "cleared";
    return { id: c.id, status: c.status };
  },
});
tool({
  name: "claim_assign", title: "Assign adjuster", domain: "claims",
  description: "Assign a claim to an adjuster (or pick the adjuster with the fewest open claims when adjuster is omitted).",
  inputSchema: S({ id: str("Claim id"), adjuster: str("Adjuster name") }, ["id"]),
  run: ({ id: cid, adjuster }, ctx) => {
    const c = findClaim(cid);
    if (!adjuster) {
      const load = {};
      for (const x of st().claims) if (x.adjuster && ["Triage", "Investigating", "Pending approval"].includes(x.status)) load[x.adjuster] = (load[x.adjuster] || 0) + 1;
      adjuster = ["S. Nair", "M. Al Ali", "J. Ortega", "H. Darwish", "K. Pillai"].sort((a, b) => (load[a] || 0) - (load[b] || 0))[0];
    }
    c.adjuster = adjuster;
    c.history.push({ ts: now(), status: c.status, by: ctx.actor, note: `Assigned to ${adjuster}` });
    db.save();
    return { id: c.id, adjuster };
  },
});
tool({
  name: "claims_analytics", title: "Claims analytics", domain: "claims", readOnly: true,
  description: "Portfolio KPIs: open claims and exposure, average risk, high-risk share, confirmed fraud and savings, straight-through rate, SLA breaches, weekly volumes, mix by line, top fraud signals.",
  inputSchema: S(),
  run: () => claimsAnalytics(st().claims),
});

// ======================= Governance =======================
tool({
  name: "governance_status", title: "Governance posture", domain: "governance", readOnly: true,
  description: "Control-plane posture: policy compliance %, secure score, open findings, compliance by category, healthy resources, active agents and open alerts.",
  inputSchema: S(),
  run: () => {
    const g = governanceStatus(st().governance);
    return { ...g, findings: g.findings.slice(0, 50), openAlerts: st().alerts.filter((a) => a.status === "open").length, activeAgents: hooks.engine?.agents().length || 0 };
  },
});
tool({
  name: "resources_query", title: "Resource graph query", domain: "governance", readOnly: true,
  description: "Query cloud resources (resource-graph style) by type, environment or subscription; optionally only the ones with policy findings.",
  inputSchema: S({ type: str("Resource type, e.g. Storage Account"), env: str("prod or dev", { enum: ["prod", "dev"] }), subscription: str("Subscription id"), nonCompliantOnly: bool("Only resources with findings") }),
  run: ({ type, env, subscription, nonCompliantOnly }) => {
    const g = st().governance;
    const { findings } = governanceStatus(g);
    let xs = g.resources;
    if (type) xs = xs.filter((r) => r.type.toLowerCase() === type.toLowerCase());
    if (env) xs = xs.filter((r) => r.env === env);
    if (subscription) xs = xs.filter((r) => r.subscription === subscription);
    const out = xs.map((r) => ({ ...r, findings: findings.filter((f) => f.resourceId === r.id).map((f) => ({ policyId: f.policyId, policy: f.policy, severity: f.severity, effect: f.effect })) }));
    return { total: out.length, resources: nonCompliantOnly ? out.filter((r) => r.findings.length) : out };
  },
});
tool({
  name: "policies_list", title: "List guardrail policies", domain: "governance", readOnly: true,
  description: "All guardrail policies with category, effect (Deny / Audit / Remediate), severity, scope and live compliance.",
  inputSchema: S(),
  run: () => {
    const g = st().governance;
    return g.policies.map((p) => {
      const ev = g.resources.map((r) => evaluatePolicy(p, r)).filter((x) => x !== null);
      return { ...p, checks: ev.length, compliant: ev.filter(Boolean).length, pct: ev.length ? round((100 * ev.filter(Boolean).length) / ev.length, 1) : 100 };
    });
  },
});
tool({
  name: "policy_toggle", title: "Enable/disable policy", domain: "governance",
  description: "Turn a guardrail policy assignment on or off.",
  inputSchema: S({ id: str("Policy id"), enabled: bool("On or off") }, ["id", "enabled"]),
  run: ({ id: pid, enabled }) => {
    const p = st().governance.policies.find((x) => x.id === pid);
    must(p, `No policy ${pid}`);
    p.enabled = enabled;
    db.save();
    db.emit("governance.updated");
    return p;
  },
});
const FIX = {
  "pol-encrypt-rest": (c) => (c.encryptionAtRest = true), "pol-tls12": (c) => (c.minTls = "1.2"), "pol-no-public": (c) => (c.publicAccess = false),
  "pol-diag-logs": (c) => (c.diagnostics = true), "pol-kv-purge": (c) => (c.purgeProtection = true), "pol-backup": (c) => (c.backup = true),
  "pol-private-endpoint": (c) => (c.privateEndpoint = true), "pol-mfa": (c) => (c.mfa = true),
};
tool({
  name: "resource_remediate", title: "Remediate resource", domain: "governance",
  description: "Apply the remediation for one policy finding on one resource (e.g. enforce TLS 1.2, disable public access, turn on diagnostics, add missing tags). Region violations can't be auto-fixed.",
  inputSchema: S({ resourceId: str("Resource id"), policyId: str("Policy id") }, ["resourceId", "policyId"]),
  run: ({ resourceId, policyId }) => {
    const g = st().governance;
    const r = g.resources.find((x) => x.id === resourceId);
    const p = g.policies.find((x) => x.id === policyId);
    must(r && p, "Unknown resource or policy");
    if (policyId === "pol-region") return { resourceId, policyId, remediated: false, reason: "Data residency can't be fixed in place; the workload must be redeployed to a UAE region." };
    if (policyId === "pol-tags") { r.tags = { ...r.tags, owner: r.tags.owner || "platform-team", costCenter: r.tags.costCenter || "CC-000", dataClass: r.tags.dataClass || "Internal" }; }
    else FIX[policyId]?.(r.config);
    r.lastRemediated = now();
    db.save();
    db.emit("governance.updated");
    return { resourceId, resource: r.name, policyId, remediated: evaluatePolicy(p, r) !== false };
  },
});
tool({
  name: "identities_list", title: "List privileged identities", domain: "governance", readOnly: true,
  description: "Users, guests and service principals with role assignments and days since last sign-in.",
  inputSchema: S(),
  run: () => st().governance.identities,
});
tool({
  name: "identity_revoke", title: "Revoke role assignment", domain: "governance",
  description: "Revoke an identity's privileged role assignment.",
  inputSchema: S({ id: str("Identity id"), reason: str("Why") }, ["id"]),
  run: ({ id: iid, reason }) => {
    const i = st().governance.identities.find((x) => x.id === iid);
    must(i, `No identity ${iid}`);
    i.active = false; i.revokedAt = now(); i.revokeReason = reason || null;
    db.save();
    db.emit("governance.updated");
    return i;
  },
});
tool({
  name: "audit_log_query", title: "Query audit trail", domain: "governance", readOnly: true,
  description: "Search the immutable audit trail of every agent and user action: policy checks, access checks, tool calls, results, approvals.",
  inputSchema: S({ actor: str("Agent or user"), runId: str("Workflow run id"), result: str("PASS, SUCCESS, ALLOWED, DENIED, FAILED, STORED, APPROVED, REJECTED"), limit: num("Max entries (default 50)") }),
  run: ({ actor, runId, result, limit = 50 }) => {
    let xs = [...st().audit].reverse();
    if (actor) xs = xs.filter((e) => e.actor?.toLowerCase().includes(actor.toLowerCase()));
    if (runId) xs = xs.filter((e) => e.runId === runId);
    if (result) xs = xs.filter((e) => e.result === result.toUpperCase());
    return { total: xs.length, entries: xs.slice(0, Math.min(500, limit)) };
  },
});
tool({
  name: "documents_list", title: "List documents", domain: "governance", readOnly: true,
  description: "Reports and evidence documents produced by agents.",
  inputSchema: S(),
  run: () => [...st().documents].reverse().map(({ content, ...d }) => d),
});
tool({
  name: "document_get", title: "Read document", domain: "governance", readOnly: true,
  description: "Read one agent-produced document including its full content.",
  inputSchema: S({ id: str("Document id") }, ["id"]),
  run: ({ id: did }) => { const d = st().documents.find((x) => x.id === did); must(d, `No document ${did}`); return d; },
});
tool({
  name: "document_create", title: "Store document", domain: "governance",
  description: "Store a report or evidence document (markdown content) in the document library.",
  inputSchema: S({ name: str("File name"), kind: str("Type", { enum: ["pdf", "xlsx", "md", "pbix"] }), summary: str("One-line summary"), content: str("Markdown content") }, ["name", "content"]),
  run: (a, ctx) => {
    const d = { id: id("doc"), name: a.name, kind: a.kind || "md", summary: a.summary || "", content: a.content, size: Buffer.byteLength(a.content), ts: now(), by: ctx.actor, runId: ctx.runId || null };
    st().documents.push(d);
    db.save();
    db.emit("document.created", { document: { id: d.id, name: d.name } });
    return { id: d.id, name: d.name };
  },
});

// ======================= Funds =======================
tool({
  name: "fund_overview", title: "Fund overview", domain: "funds", readOnly: true,
  description: "Fund dashboard: net assets (AUM), return vs CDI and IMA-B, quota value, investors, exposure, allocation by asset class, split by indexer, net flows and top holdings for a period.",
  inputSchema: S({ days: num("Period in business days: 22, 66 or 252 (default 66 ≈ 90 calendar days)") }),
  run: ({ days = 66 }) => {
    const f = st().funds;
    const a = fundAnalytics(f, Math.min(f.nav.length - 1, Math.max(5, days)));
    return { fund: f.name, currency: f.currency, ...a };
  },
});
tool({
  name: "fund_risk_indicators", title: "Fund risk indicators", domain: "funds", readOnly: true,
  description: "Annualised volatility, 10-day VaR (95%), Sharpe vs CDI, max drawdown, beta and tracking error vs IMA-B, with the mandate limits and any breaches.",
  inputSchema: S({ days: num("Look-back in business days (default 66)") }),
  run: ({ days = 66 }) => {
    const f = st().funds;
    const a = fundAnalytics(f, days);
    const breaches = [];
    if (a.risk.var95 > f.limits.var95) breaches.push(`VaR ${a.risk.var95}% above the ${f.limits.var95}% limit`);
    if (a.risk.maxDrawdown < f.limits.maxDrawdown) breaches.push(`Drawdown ${a.risk.maxDrawdown}% beyond the ${f.limits.maxDrawdown}% limit`);
    return { asOf: a.asOf, ...a.risk, limits: f.limits, breaches };
  },
});
tool({
  name: "fund_flows", title: "Fund flows", domain: "funds", readOnly: true,
  description: "Daily subscriptions and redemptions with net flow for the period.",
  inputSchema: S({ days: num("Business days (default 66)") }),
  run: ({ days = 66 }) => { const xs = st().funds.flows.slice(-days); return { net: xs.reduce((s, x) => s + x.net, 0), days: xs }; },
});
tool({
  name: "fund_book_nav", title: "Book daily NAV", domain: "funds",
  description: "Daily close: price the portfolio, book the quota and net assets for the next business day (or re-mark today), and record the day's flows.",
  inputSchema: S({ shock: num("Optional market move in % to apply (stress test), e.g. -1.5") }),
  run: ({ shock }) => {
    const f = st().funds;
    const last = f.nav.at(-1);
    const r = rng(Date.now() % 1e9);
    let d = new Date(last.date + "T00:00:00Z");
    do d = new Date(+d + 86400000); while ([0, 6].includes(d.getUTCDay()));
    const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    const remark = d > today;
    const ret = shock != null ? shock / 100 : 0.00042 + (r() - 0.48) * 0.0034;
    const net = Math.round(((r() - 0.38) * 9e6) / 1000) * 1000;
    const base = remark ? f.nav.at(-2) || last : last;
    const point = { date: remark ? last.date : d.toISOString().slice(0, 10), quota: round(base.quota * (1 + ret), 6), cdi: round(base.cdi * 1.1065 ** (1 / 252), 4), imab: round(base.imab * (1 + 0.00036 + (r() - 0.5) * 0.0042), 4), aum: Math.round(base.aum * (1 + ret) + net) };
    if (remark) { f.nav[f.nav.length - 1] = point; f.flows[f.flows.length - 1] = { date: point.date, inflow: Math.max(0, net), outflow: Math.min(0, net), net }; }
    else { f.nav.push(point); f.flows.push({ date: point.date, inflow: Math.max(0, net), outflow: Math.min(0, net), net }); f.investors.push({ date: point.date, count: f.investors.at(-1).count + Math.round(net / 1e6) }); }
    db.save();
    db.emit("fund.updated");
    return { booked: point.date, mode: remark ? "re-marked today" : "new business day", dailyReturnPct: round(100 * ret, 3), quota: point.quota, aum: point.aum, netFlow: net };
  },
});

// ======================= Agents, workflows, approvals, automations =======================
tool({
  name: "agents_list", title: "List agents", domain: "platform", readOnly: true,
  description: "The agent fleet: each agent's role, model, allowed tools, status, runs and success rate.",
  inputSchema: S(),
  run: () => hooks.engine.agents(),
});
tool({
  name: "workflows_list", title: "List workflows", domain: "platform", readOnly: true,
  description: "Available multi-stage workflows (Intake → Plan → Execute → Validate → Deliver) with their steps and inputs.",
  inputSchema: S(),
  run: () => hooks.engine.workflows(),
});
tool({
  name: "workflow_run", title: "Run workflow", domain: "platform",
  description: "Start a workflow run. Returns the run id at once; poll workflow_run_get for progress. Inputs: claim_intake_triage {claimId}, fraud_investigation {claimId}, governance_policy_scan {}, access_review {}, fund_daily_close {shock?}, executive_brief {focus?}.",
  inputSchema: S({ workflowId: str("Workflow id", { enum: ["claim_intake_triage", "fraud_investigation", "governance_policy_scan", "access_review", "fund_daily_close", "executive_brief"] }), input: { type: "object", description: "Workflow input", additionalProperties: true } }, ["workflowId"]),
  run: ({ workflowId, input = {} }, ctx) => {
    const run = hooks.engine.start(workflowId, input, { trigger: { type: ctx.kind === "mcp" ? "mcp" : "manual", by: ctx.actor } });
    return { runId: run.id, workflowId, status: run.status };
  },
});
tool({
  name: "workflow_run_get", title: "Get workflow run", domain: "platform", readOnly: true,
  description: "A workflow run with its current stage, every step (agent, tool, status, duration), its log and its result.",
  inputSchema: S({ runId: str("Run id") }, ["runId"]),
  run: ({ runId }) => { const r = st().runs.find((x) => x.id === runId); must(r, `No run ${runId}`); return r; },
});
tool({
  name: "runs_list", title: "List workflow runs", domain: "platform", readOnly: true,
  description: "Recent workflow runs, newest first, optionally filtered by status or workflow.",
  inputSchema: S({ status: str("running, waiting_approval, completed, failed, interrupted"), workflowId: str("Workflow id"), limit: num("Max (default 20)") }),
  run: ({ status, workflowId, limit = 20 }) => [...st().runs].reverse().filter((r) => (!status || r.status === status) && (!workflowId || r.workflowId === workflowId)).slice(0, limit).map(({ log, steps, ...r }) => ({ ...r, steps: steps.length })),
});
tool({
  name: "approvals_list", title: "List approvals", domain: "platform", readOnly: true,
  description: "Human-in-the-loop approval requests raised by agents (high-value payouts, production remediations, access revocations).",
  inputSchema: S({ status: str("pending, approved, rejected, expired") }),
  run: ({ status }) => [...st().approvals].reverse().filter((a) => !status || a.status === status),
});
tool({
  name: "approval_decide", title: "Decide approval", domain: "platform",
  description: "Approve or reject a pending approval. The waiting workflow resumes immediately.",
  inputSchema: S({ id: str("Approval id"), decision: str("approve or reject", { enum: ["approve", "reject"] }), comment: str("Comment"), decidedBy: str("Name of the approver") }, ["id", "decision"]),
  run: ({ id: aid, decision, comment, decidedBy }, ctx) => hooks.engine.decide(aid, decision, decidedBy || ctx.actor, comment),
});
tool({
  name: "alerts_list", title: "List alerts", domain: "platform", readOnly: true,
  description: "Operational alerts raised by agents and automations (fraud, governance, fund limits).",
  inputSchema: S({ status: str("open, acknowledged, resolved"), domain: str("claims, governance, funds, platform") }),
  run: ({ status, domain }) => [...st().alerts].reverse().filter((a) => (!status || a.status === status) && (!domain || a.domain === domain)).slice(0, 100),
});
tool({
  name: "alert_update", title: "Update alert", domain: "platform",
  description: "Acknowledge or resolve an alert.",
  inputSchema: S({ id: str("Alert id"), status: str("New status", { enum: ["acknowledged", "resolved", "open"] }) }, ["id", "status"]),
  run: ({ id: aid, status }, ctx) => {
    const a = st().alerts.find((x) => x.id === aid);
    must(a, `No alert ${aid}`);
    a.status = status; a.updatedBy = ctx.actor; a.updatedAt = now();
    db.save();
    db.emit("alert.updated", { alertId: a.id });
    return a;
  },
});
tool({
  name: "automations_list", title: "List automations", domain: "platform", readOnly: true,
  description: "Automation rules: event or schedule triggers that start workflows, with run counts.",
  inputSchema: S(),
  run: () => st().automations,
});
tool({
  name: "automation_toggle", title: "Enable/disable automation", domain: "platform",
  description: "Turn an automation rule on or off.",
  inputSchema: S({ id: str("Automation id"), enabled: bool("On or off") }, ["id", "enabled"]),
  run: ({ id: aid, enabled }) => {
    const a = st().automations.find((x) => x.id === aid);
    must(a, `No automation ${aid}`);
    a.enabled = enabled;
    db.save();
    db.emit("automation.updated", { automationId: a.id });
    return a;
  },
});
tool({
  name: "notify", title: "Send notification", domain: "platform",
  description: "Post a notification to the operations inbox (bell icon).",
  inputSchema: S({ text: str("Message"), ref: str("Optional reference, e.g. a claim or run id") }, ["text"]),
  run: ({ text, ref }) => db.notify(text, ref),
});

export const TOOLS = T;
export const toolByName = new Map(T.map((t) => [t.name, t]));
export { ToolError };

/** Execute a tool directly (REST / MCP / copilot). Every call is written to the audit trail. */
export async function callTool(name, args = {}, ctx = { actor: "user", kind: "user" }) {
  const t = toolByName.get(name);
  if (!t) throw new ToolError(`Unknown tool ${name}`);
  const started = Date.now();
  try {
    const out = await t.run(args || {}, ctx);
    if (!t.readOnly || ctx.kind === "mcp") db.audit({ actor: ctx.actor, kind: ctx.kind, action: t.title, tool: name, target: args.id || args.claimId || args.resourceId || args.workflowId || null, result: "SUCCESS", ms: Date.now() - started, runId: ctx.runId || null });
    return out;
  } catch (e) {
    db.audit({ actor: ctx.actor, kind: ctx.kind, action: t.title, tool: name, result: "FAILED", detail: e.message, runId: ctx.runId || null });
    throw e;
  }
}
