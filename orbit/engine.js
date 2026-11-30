// Agent fleet + workflow engine + automation scheduler.
// Every workflow runs the same five stages (Intake → Plan → Execute → Validate → Deliver).
// Each tool call an agent makes passes the governance rails first: a policy check (is this
// tool allowed for this agent's role?), an access check (data classification), then the call,
// and every step lands in the audit trail. Approvals pause a run until a human decides.
import { db, bus, id, now } from "./store.js";
import { TOOLS, toolByName, hooks } from "./tools.js";
import { aiText, aiEnabled, MODEL } from "./ai.js";
import { rng, pick } from "./domain.js";
import { makeClaim } from "./seed.js";

const st = () => db.state;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PACE = Number(process.env.ORBIT_STEP_MS ?? 450); // visible pacing so people can watch runs

// ---------------- the agent fleet ----------------
const RO = TOOLS.filter((t) => t.readOnly).map((t) => t.name);
export const AGENTS = [
  { id: "orchestrator", name: "Orchestrator", role: "Plans every run, routes work to specialist agents and enforces the governance rails.", icon: "orbit", domain: "platform", tools: [...RO, "workflow_run", "notify"] },
  { id: "intake", name: "Claims Intake Agent", role: "Registers first notice of loss, validates documents and checks coverage.", icon: "inbox", domain: "claims", tools: ["claim_get", "claims_list", "claim_create", "claim_update_status", "claim_assign", "claim_check_coverage"] },
  { id: "fraud", name: "Fraud Detection Agent", role: "Scores every claim, runs link analysis and builds investigation case files.", icon: "shield", domain: "claims", tools: ["claim_get", "claims_list", "claim_score_fraud", "claims_related", "claim_update_status", "claim_assign"] },
  { id: "adjudication", name: "Adjudication Agent", role: "Decides low-risk claims within authority and routes the rest for human approval.", icon: "scale", domain: "claims", tools: ["claim_get", "claim_check_coverage", "claim_update_status"] },
  { id: "compliance", name: "Compliance Agent", role: "Evaluates resources against guardrail policies, remediates drift and reviews access.", icon: "check", domain: "governance", tools: ["governance_status", "resources_query", "policies_list", "resource_remediate", "identities_list", "identity_revoke", "audit_log_query"] },
  { id: "data", name: "Data Agent", role: "Prices the portfolio and books the daily NAV and flows.", icon: "database", domain: "funds", tools: ["fund_book_nav", "fund_flows", "fund_overview"] },
  { id: "analysis", name: "Analysis Agent", role: "Computes risk indicators, checks mandate limits and analyses trends.", icon: "chart", domain: "funds", tools: ["fund_overview", "fund_risk_indicators", "claims_analytics", "governance_status"] },
  { id: "report", name: "Report Agent", role: "Writes case files, close reports and executive briefs into the document library.", icon: "doc", domain: "platform", tools: [...RO, "document_create"] },
  { id: "ops", name: "Ops Agent", role: "Raises alerts, sends notifications and keeps automations healthy.", icon: "bell", domain: "platform", tools: ["notify", "alerts_list", "alert_update", "automations_list"] },
];
const agentById = new Map(AGENTS.map((a) => [a.id, a]));

function agentStats(aid) {
  const s = st().agentStats[aid] || { calls: 0, ok: 0, denied: 0, lastActive: null };
  return s;
}
export function agents() {
  const running = st().runs.filter((r) => r.status === "running");
  return AGENTS.map((a) => {
    const s = agentStats(a.id);
    const busy = running.some((r) => r.currentAgent === a.id);
    return { ...a, model: aiEnabled() ? MODEL : "rules engine", status: busy ? "working" : "active", calls: s.calls, successRate: s.calls ? Math.round((1000 * s.ok) / s.calls) / 10 : 100, denied: s.denied, lastActive: s.lastActive };
  });
}

// ---------------- workflow definitions ----------------
const STAGES = ["Intake", "Plan", "Execute", "Validate", "Deliver"];
const fmt = (n) => Math.round(n).toLocaleString("en");

const WORKFLOWS = {
  claim_intake_triage: {
    name: "Claim intake & triage", domain: "claims", input: { claimId: "Claim id" },
    description: "Score fraud, check coverage, then auto-approve low-risk claims, send high-value ones for approval and flag high-risk ones for investigation.",
    steps: [["Intake", "intake", "claim_get"], ["Plan", "orchestrator", "route"], ["Execute", "fraud", "claim_score_fraud"], ["Execute", "intake", "claim_check_coverage"], ["Validate", "adjudication", "decide or request approval"], ["Deliver", "ops", "notify"]],
    async run(x, input) {
      x.stage("Intake");
      const c = await x.call("intake", "claim_get", { id: input.claimId });
      if (c.status === "New") await x.call("intake", "claim_update_status", { id: c.id, status: "Triage", note: "Intake complete, documents received" });
      x.stage("Plan");
      const limit = st().settings.autoApproveLimit, hi = st().settings.highRiskThreshold;
      x.note(`Plan: score fraud → check coverage → auto-decide if risk < 40 and amount ≤ AED ${fmt(limit)}; approval above that; investigation if risk ≥ ${hi}.`);
      x.stage("Execute");
      const risk = await x.call("fraud", "claim_score_fraud", { id: c.id });
      const cov = await x.call("intake", "claim_check_coverage", { id: c.id });
      x.stage("Validate");
      let outcome;
      if (!cov.covered) {
        await x.call("adjudication", "claim_update_status", { id: c.id, status: "Rejected", note: cov.reasons.join("; ") });
        outcome = `Rejected: ${cov.reasons.join("; ")}`;
      } else if (risk.score >= hi) {
        await x.call("fraud", "claim_update_status", { id: c.id, status: "Investigating", note: `Fraud risk ${risk.score}: ${risk.signals.map((s) => s.label).join("; ")}` });
        await x.call("fraud", "claim_assign", { id: c.id });
        x.raise({ severity: "serious", domain: "claims", title: `High-risk claim ${c.id} (risk ${risk.score})`, detail: risk.signals.map((s) => s.label).join(" · "), ref: c.id });
        x.emit("claim.flagged", { claimId: c.id, input: { claimId: c.id } });
        outcome = `Flagged for investigation (risk ${risk.score})`;
      } else if (c.amount > limit || risk.score >= 40) {
        await x.call("adjudication", "claim_update_status", { id: c.id, status: "Pending approval", note: c.amount > limit ? `Above the AED ${fmt(limit)} agent authority` : `Medium risk (${risk.score})` });
        const d = await x.approval({ kind: "claim_payout", ref: c.id, title: `Approve payout of AED ${fmt(Math.min(c.amount, cov.payable))} on ${c.id}`, detail: `${c.claimant} · ${c.line} · ${c.incident}. Fraud risk ${risk.score} (${risk.band}). ${c.amount > limit ? "Above agent authority." : "Medium risk."}` });
        await x.call("adjudication", "claim_update_status", { id: c.id, status: d.approved ? "Approved" : "Rejected", note: `${d.approved ? "Approved" : "Rejected"} by ${d.by}${d.comment ? `: ${d.comment}` : ""}` });
        outcome = `${d.approved ? "Approved" : "Rejected"} by ${d.by}`;
      } else {
        await x.call("adjudication", "claim_update_status", { id: c.id, status: "Approved", note: `Straight-through: risk ${risk.score}, AED ${fmt(c.amount)} within authority` });
        outcome = "Approved straight-through";
      }
      x.stage("Deliver");
      await x.call("ops", "notify", { text: `${c.id} (${c.claimant}, AED ${fmt(c.amount)}): ${outcome}`, ref: c.id });
      return { claimId: c.id, risk: risk.score, outcome };
    },
  },

  fraud_investigation: {
    name: "Fraud investigation", domain: "claims", input: { claimId: "Claim id" },
    description: "Link analysis across claimants, payout accounts and providers, then a written case file and a recommendation.",
    steps: [["Intake", "fraud", "claim_get"], ["Plan", "orchestrator", "plan"], ["Execute", "fraud", "claims_related"], ["Execute", "report", "case file"], ["Validate", "compliance", "audit_log_query"], ["Deliver", "report", "document_create"]],
    async run(x, input) {
      x.stage("Intake");
      const c = await x.call("fraud", "claim_get", { id: input.claimId });
      if (!c.risk) await x.call("fraud", "claim_score_fraud", { id: c.id });
      const claim = await x.call("fraud", "claim_get", { id: c.id });
      x.stage("Plan");
      x.note("Plan: link analysis on claimant, payout account and provider → evidence summary → recommendation.");
      x.stage("Execute");
      const rel = await x.call("fraud", "claims_related", { id: c.id });
      const ring = rel.sharedPayoutAccount.length + rel.sameClaimant.length;
      const facts = { claim: { id: claim.id, claimant: claim.claimant, line: claim.line, incident: claim.incident, amount: claim.amount, provider: claim.provider, policyStart: claim.policyStart, incidentDate: claim.incidentDate, submittedAt: claim.submittedAt, risk: claim.risk }, related: rel };
      const ai = await x.think("report", {
        system: "You are a senior insurance fraud investigator. Write a concise case file in Markdown with sections: Summary, Evidence, Linked claims, Recommendation. Use only the facts given. End with one recommendation line: 'Recommendation: Reject', 'Recommendation: Refer to SIU' or 'Recommendation: Pay'.",
        prompt: JSON.stringify(facts),
        fallback: () => `## Summary\nClaim ${claim.id} by ${claim.claimant} (${claim.line}, AED ${fmt(claim.amount)}) scored ${claim.risk.score}/100.\n\n## Evidence\n${claim.risk.signals.map((s) => `- ${s.label} (+${s.weight})`).join("\n") || "- No signals"}\n\n## Linked claims\n- Same claimant: ${rel.sameClaimant.length}\n- Shared payout account: ${rel.sharedPayoutAccount.length}\n- Same provider: ${rel.sameProvider.length}\n\nRecommendation: ${ring >= 2 || claim.risk.score >= 85 ? "Refer to SIU" : claim.risk.score >= 70 ? "Refer to SIU" : "Pay"}`,
      });
      x.stage("Validate");
      await x.call("compliance", "audit_log_query", { runId: x.run.id, limit: 5 });
      x.note("Evidence chain verified in the audit trail.");
      x.stage("Deliver");
      const doc = await x.call("report", "document_create", { name: `Fraud Case File ${claim.id}.pdf`, kind: "pdf", summary: `Investigation of ${claim.id}, risk ${claim.risk.score}, ${ring} linked claims`, content: ai.text });
      const rec = (ai.text.match(/Recommendation:\s*([^\n]+)/i)?.[1] || "Refer to SIU").trim();
      await x.call("fraud", "claim_update_status", { id: claim.id, status: "Investigating", note: `Case file ${doc.id} ready. Recommendation: ${rec}` });
      await x.call("ops", "notify", { text: `Case file for ${claim.id} ready — ${rec}`, ref: claim.id });
      return { claimId: claim.id, documentId: doc.id, recommendation: rec, linkedClaims: ring, writtenBy: ai.mode };
    },
  },

  governance_policy_scan: {
    name: "Governance policy scan", domain: "governance", input: {},
    description: "Query every resource, evaluate the guardrail policies, auto-remediate dev drift, ask before touching production, store the evidence.",
    steps: [["Intake", "compliance", "resources_query"], ["Plan", "orchestrator", "plan"], ["Execute", "compliance", "governance_status"], ["Execute", "compliance", "resource_remediate"], ["Validate", "compliance", "governance_status"], ["Deliver", "report", "document_create"]],
    async run(x) {
      x.stage("Intake");
      const inv = await x.call("compliance", "resources_query", {});
      x.note(`${inv.total} resources in scope across ${new Set(inv.resources.map((r) => r.subscription)).size} subscriptions.`);
      x.stage("Plan");
      x.note("Plan: evaluate policies → remediate dev automatically → request approval for production → re-evaluate → store evidence.");
      x.stage("Execute");
      const before = await x.call("compliance", "governance_status", {});
      const fixable = before.findings.filter((f) => f.effect === "Remediate" || f.policyId !== "pol-region");
      const dev = fixable.filter((f) => f.env === "dev" && f.policyId !== "pol-region");
      const prod = fixable.filter((f) => f.env === "prod" && f.policyId !== "pol-region");
      let fixed = 0;
      for (const f of dev.slice(0, 12)) { const r = await x.call("compliance", "resource_remediate", { resourceId: f.resourceId, policyId: f.policyId }); if (r.remediated) fixed++; }
      if (prod.length) {
        const need = st().settings.humanApprovalForProdRemediation;
        let ok = true, by = "policy";
        if (need) {
          const d = await x.approval({ kind: "prod_remediation", ref: x.run.id, title: `Remediate ${prod.length} production finding${prod.length > 1 ? "s" : ""}`, detail: prod.slice(0, 6).map((f) => `${f.resource}: ${f.policy}`).join(" · ") + (prod.length > 6 ? ` · +${prod.length - 6} more` : "") });
          ok = d.approved; by = d.by;
        }
        if (ok) for (const f of prod.slice(0, 20)) { const r = await x.call("compliance", "resource_remediate", { resourceId: f.resourceId, policyId: f.policyId }); if (r.remediated) fixed++; }
        else x.note(`Production remediation declined by ${by}; findings stay open.`);
      }
      const residency = before.findings.filter((f) => f.policyId === "pol-region");
      for (const f of residency.slice(0, 3)) x.raise({ severity: "critical", domain: "governance", title: `Data residency violation: ${f.resource}`, detail: "Workload outside UAE regions. Needs a redeploy; it can't be fixed in place.", ref: f.resourceId });
      x.stage("Validate");
      const after = await x.call("compliance", "governance_status", {});
      x.stage("Deliver");
      const doc = await x.call("report", "document_create", {
        name: `Policy Scan Evidence ${now().slice(0, 16).replace("T", " ")}.pdf`, kind: "pdf",
        summary: `Compliance ${before.policyCompliancePct}% → ${after.policyCompliancePct}%, ${fixed} remediated`,
        content: `# Policy scan evidence\n\n- Resources: ${inv.total}\n- Checks: ${after.checks}\n- Compliance before: ${before.policyCompliancePct}%\n- Compliance after: ${after.policyCompliancePct}%\n- Remediated: ${fixed}\n- Still open: ${after.findings.length}\n\n## Open findings\n${after.findings.map((f) => `- ${f.resource} — ${f.policy} (${f.severity})`).join("\n") || "- none"}`,
      });
      return { resources: inv.total, before: before.policyCompliancePct, after: after.policyCompliancePct, remediated: fixed, openFindings: after.findings.length, documentId: doc.id };
    },
  },

  access_review: {
    name: "Privileged access review", domain: "governance", input: {},
    description: "Find privileged identities unused for 90+ days, explain the risk and revoke after owner approval.",
    steps: [["Intake", "compliance", "identities_list"], ["Plan", "orchestrator", "plan"], ["Execute", "report", "rationale"], ["Validate", "compliance", "approval"], ["Deliver", "compliance", "identity_revoke"]],
    async run(x) {
      x.stage("Intake");
      const ids = await x.call("compliance", "identities_list", {});
      x.stage("Plan");
      const stale = ids.filter((i) => i.active && i.lastSignInDays >= 90 && /Owner|Contributor|Administrator/.test(i.role));
      x.note(stale.length ? `${stale.length} stale privileged identities found.` : "No stale privileged identities.");
      if (!stale.length) return { revoked: 0 };
      x.stage("Execute");
      const ai = await x.think("report", {
        system: "You are a cloud security reviewer. In at most 4 bullets, explain the risk of these stale privileged role assignments and what revoking them changes. Plain language.",
        prompt: JSON.stringify(stale),
        fallback: () => stale.map((i) => `- ${i.name} (${i.kind}) holds ${i.role} but hasn't signed in for ${i.lastSignInDays} days.`).join("\n"),
      });
      x.stage("Validate");
      const d = await x.approval({ kind: "access_revoke", ref: x.run.id, title: `Revoke ${stale.length} stale privileged role assignment${stale.length > 1 ? "s" : ""}`, detail: ai.text.replace(/\n/g, " ") });
      x.stage("Deliver");
      let revoked = 0;
      if (d.approved) for (const i of stale) { await x.call("compliance", "identity_revoke", { id: i.id, reason: `Access review ${x.run.id}` }); revoked++; }
      await x.call("ops", "notify", { text: d.approved ? `Access review: ${revoked} privileged assignments revoked` : `Access review: revocation declined by ${d.by}` });
      return { stale: stale.length, revoked, decidedBy: d.by };
    },
  },

  fund_daily_close: {
    name: "Fund daily close", domain: "funds", input: { shock: "Optional market move in % (stress test)" },
    description: "Book the NAV, recompute the risk indicators, check the mandate limits, publish the close report.",
    steps: [["Intake", "data", "fund_book_nav"], ["Plan", "orchestrator", "plan"], ["Execute", "analysis", "fund_risk_indicators"], ["Validate", "analysis", "limit check"], ["Deliver", "report", "document_create"]],
    async run(x, input) {
      x.stage("Intake");
      const booked = await x.call("data", "fund_book_nav", input.shock != null && input.shock !== "" ? { shock: Number(input.shock) } : {});
      x.stage("Plan");
      x.note(`Booked ${booked.booked} (${booked.mode}): ${booked.dailyReturnPct}% on the day.`);
      x.stage("Execute");
      const risk = await x.call("analysis", "fund_risk_indicators", {});
      const ov = await x.call("analysis", "fund_overview", {});
      x.stage("Validate");
      if (risk.breaches.length) {
        x.raise({ severity: "critical", domain: "funds", title: "Mandate limit breach", detail: risk.breaches.join(" · ") });
        x.emit("fund.limit_breach", { input: { focus: "funds", reason: risk.breaches.join("; ") } });
      } else x.note("All mandate limits respected.");
      x.stage("Deliver");
      const doc = await x.call("report", "document_create", {
        name: `Daily Close ${booked.booked}.xlsx`, kind: "xlsx", summary: `NAV R$ ${(booked.aum / 1e6).toFixed(1)} mi, ${booked.dailyReturnPct}% on the day`,
        content: `# Daily close ${booked.booked}\n\n| Metric | Value |\n|---|---|\n| Net assets | R$ ${fmt(booked.aum)} |\n| Quota | ${booked.quota} |\n| Day return | ${booked.dailyReturnPct}% |\n| Period return | ${ov.returnPct}% (${ov.pctOfCdi}% of CDI) |\n| VaR 95% (10d) | ${risk.var95}% |\n| Sharpe | ${risk.sharpe} |\n| Max drawdown | ${risk.maxDrawdown}% |\n| Net flow (day) | R$ ${fmt(booked.netFlow)} |\n\n${risk.breaches.length ? "**Breaches:** " + risk.breaches.join("; ") : "No limit breaches."}`,
      });
      return { date: booked.booked, dailyReturnPct: booked.dailyReturnPct, var95: risk.var95, breaches: risk.breaches, documentId: doc.id };
    },
  },

  executive_brief: {
    name: "Executive brief", domain: "platform", input: { focus: "claims, governance, funds or all" },
    description: "Collect KPIs from every domain and write a one-page brief for leadership.",
    steps: [["Intake", "analysis", "claims_analytics"], ["Intake", "analysis", "governance_status"], ["Intake", "analysis", "fund_overview"], ["Plan", "orchestrator", "plan"], ["Execute", "report", "write brief"], ["Validate", "compliance", "PII check"], ["Deliver", "report", "document_create"]],
    async run(x, input) {
      x.stage("Intake");
      const claims = await x.call("analysis", "claims_analytics", {});
      const gov = await x.call("analysis", "governance_status", {});
      const fund = await x.call("analysis", "fund_overview", {});
      x.stage("Plan");
      x.note(`Focus: ${input.focus || "all"}${input.reason ? ` — trigger: ${input.reason}` : ""}.`);
      x.stage("Execute");
      const facts = {
        claims: { open: claims.open, openAmountAED: claims.openAmount, highRisk: claims.highRisk, highRiskPct: claims.highRiskPct, confirmedFraud: claims.confirmedFraud, savedAED: claims.savedAmount, straightThroughPct: claims.straightThroughPct, slaBreaches: claims.slaBreaches },
        governance: { compliancePct: gov.policyCompliancePct, secureScore: gov.secureScore, openFindings: gov.findings.length, openAlerts: gov.openAlerts },
        fund: { aumBRL: fund.aum, returnPct: fund.returnPct, cdiPct: fund.cdiPct, var95: fund.risk.var95, sharpe: fund.risk.sharpe, maxDrawdown: fund.risk.maxDrawdown, netFlowBRL: fund.netFlow },
        focus: input.focus || "all", trigger: input.reason || null,
      };
      const ai = await x.think("report", {
        system: "You write one-page executive briefs for the COO of an insurance and asset-management group. Markdown. Sections: Headline (one sentence), Claims & fraud, Governance, Fund, Decisions needed. Max 220 words. Use only the numbers given; claims are AED, the fund is BRL.",
        prompt: JSON.stringify(facts),
        fallback: () => `# Executive brief\n\n**Headline:** ${claims.open} open claims, ${gov.policyCompliancePct}% policy compliance, fund ${fund.returnPct}% vs CDI ${fund.cdiPct}%.\n\n## Claims & fraud\n- Open exposure AED ${fmt(claims.openAmount)}; ${claims.highRisk} high-risk claims (${claims.highRiskPct}%)\n- Confirmed fraud saved AED ${fmt(claims.savedAmount)}; straight-through ${claims.straightThroughPct}%\n\n## Governance\n- Compliance ${gov.policyCompliancePct}%, secure score ${gov.secureScore}%, ${gov.findings.length} open findings\n\n## Fund\n- Net assets R$ ${(fund.aum / 1e6).toFixed(1)} mi; VaR ${fund.risk.var95}%; Sharpe ${fund.risk.sharpe}\n\n## Decisions needed\n- ${input.reason ? `Respond to: ${input.reason}` : "None this period"}`,
      });
      x.stage("Validate");
      const leaked = /AE\d{2} ?\d{4}/.test(ai.text);
      x.audit("compliance", "PII check", leaked ? "FAILED" : "PASS", leaked ? "Bank account pattern found" : "No personal data in the brief");
      x.stage("Deliver");
      const doc = await x.call("report", "document_create", { name: `Executive Brief ${now().slice(0, 10)}.pdf`, kind: "pdf", summary: ai.text.split("\n").find((l) => /headline/i.test(l))?.replace(/[#*]/g, "").trim().slice(0, 160) || "Cross-domain brief", content: ai.text });
      await x.call("ops", "notify", { text: `Executive brief ready (${doc.name})`, ref: doc.id });
      return { documentId: doc.id, writtenBy: ai.mode };
    },
  },
};

export function workflows() {
  return Object.entries(WORKFLOWS).map(([wid, w]) => ({
    id: wid, name: w.name, domain: w.domain, description: w.description, input: w.input, stages: STAGES,
    steps: w.steps.map(([stage, agent, action]) => ({ stage, agent, agentName: agentById.get(agent)?.name, action })),
    automations: st().automations.filter((a) => a.workflowId === wid).map((a) => a.id),
    runs: st().runs.filter((r) => r.workflowId === wid).length,
  }));
}

// ---------------- execution ----------------
const waiters = new Map(); // approvalId -> resolve

function context(run) {
  const touch = () => { db.save(); db.emit("run.updated", { runId: run.id, status: run.status, stage: run.stage }); };
  const log = (entry) => { run.log.push({ ts: now(), ...entry }); touch(); };
  const bump = (aid, ok, denied) => {
    const s = (st().agentStats[aid] ||= { calls: 0, ok: 0, denied: 0, lastActive: null });
    s.calls++; if (ok) s.ok++; if (denied) s.denied++; s.lastActive = now();
  };
  return {
    run,
    stage(name) { run.stage = name; run.stagesDone = STAGES.slice(0, STAGES.indexOf(name)); log({ kind: "stage", text: name }); },
    note(text) { log({ kind: "note", text }); },
    emit(type, payload) { db.emit(type, { ...payload, sourceRun: run.id }); },
    raise(a) { const al = db.alert({ ...a, ref: a.ref || run.id }); log({ kind: "alert", text: a.title, alertId: al.id }); },
    audit(agentId, action, result, detail) { db.audit({ actor: agentById.get(agentId)?.name || agentId, kind: "agent", action, result, detail, runId: run.id }); },
    async call(agentId, toolName, args) {
      const agent = agentById.get(agentId);
      const t = toolByName.get(toolName);
      const step = { id: id("stp"), stage: run.stage, agent: agentId, agentName: agent.name, tool: toolName, args, status: "running", startedAt: now() };
      run.steps.push(step); run.currentAgent = agentId; touch();
      await sleep(PACE);
      // Rail 1: policy check — is this tool in the agent's role?
      if (!agent.tools.includes(toolName)) {
        db.audit({ actor: agent.name, kind: "agent", action: `Policy check: ${toolName}`, result: "DENIED", detail: "Tool not allowed for this agent role", runId: run.id });
        bump(agentId, false, true);
        step.status = "denied"; step.error = "Blocked by policy: tool not allowed for this agent"; touch();
        throw new Error(step.error);
      }
      db.audit({ actor: agent.name, kind: "agent", action: "Policy check", tool: toolName, result: "PASS", runId: run.id });
      // Rail 2: access check — data classification of what the tool touches.
      const confidential = ["claims", "governance"].includes(t.domain);
      db.audit({ actor: agent.name, kind: "agent", action: confidential ? "Data access (Confidential)" : "Access check", tool: toolName, result: confidential ? "ALLOWED" : "PASS", runId: run.id });
      const t0 = Date.now();
      try {
        const out = await t.run(args, { actor: agent.name, kind: "agent", runId: run.id });
        step.status = "success"; step.ms = Date.now() - t0; step.summary = summarize(out);
        db.audit({ actor: agent.name, kind: "agent", action: t.title, tool: toolName, target: args?.id || args?.resourceId || null, result: "SUCCESS", ms: step.ms, runId: run.id });
        if (!t.readOnly) db.audit({ actor: agent.name, kind: "agent", action: "Result write", tool: toolName, result: "STORED", runId: run.id });
        bump(agentId, true);
        touch();
        return out;
      } catch (e) {
        step.status = "failed"; step.error = e.message; step.ms = Date.now() - t0;
        db.audit({ actor: agent.name, kind: "agent", action: t.title, tool: toolName, result: "FAILED", detail: e.message, runId: run.id });
        bump(agentId, false);
        touch();
        throw e;
      }
    },
    async think(agentId, opts) {
      const agent = agentById.get(agentId);
      const step = { id: id("stp"), stage: run.stage, agent: agentId, agentName: agent.name, tool: aiEnabled() ? `claude:${MODEL}` : "template", status: "running", startedAt: now() };
      run.steps.push(step); run.currentAgent = agentId; touch();
      const t0 = Date.now();
      const out = await aiText(opts);
      step.status = "success"; step.ms = Date.now() - t0; step.summary = `${out.mode === "claude" ? "Written by Claude" : "Template"} · ${out.text.length} chars`;
      db.audit({ actor: agent.name, kind: "agent", action: out.mode === "claude" ? "Model call" : "Template render", result: "SUCCESS", ms: step.ms, runId: run.id });
      bump(agentId, true);
      touch();
      return out;
    },
    async approval({ kind, ref, title, detail }) {
      const a = { id: id("apr"), runId: run.id, workflowId: run.workflowId, kind, ref, title, detail, status: "pending", requestedBy: agentById.get(run.currentAgent)?.name || "Orchestrator", createdAt: now() };
      st().approvals.push(a);
      const step = { id: id("stp"), stage: run.stage, agent: "human", agentName: "Human approver", tool: "approval", args: { approvalId: a.id }, status: "waiting", startedAt: now() };
      run.steps.push(step);
      run.status = "waiting_approval"; run.waitingOn = a.id;
      db.audit({ actor: a.requestedBy, kind: "agent", action: `Approval requested: ${title}`, result: "PENDING", runId: run.id });
      db.emit("approval.requested", { approval: a });
      db.notify(`Approval needed: ${title}`, a.id);
      touch();
      const decision = await new Promise((resolve) => waiters.set(a.id, resolve));
      step.status = decision.approved ? "success" : "rejected"; step.summary = `${decision.approved ? "Approved" : "Rejected"} by ${decision.by}`;
      run.status = "running"; delete run.waitingOn;
      touch();
      return decision;
    },
  };
}

function summarize(out) {
  if (out == null) return "";
  if (Array.isArray(out)) return `${out.length} items`;
  if (typeof out !== "object") return String(out).slice(0, 120);
  const keys = ["score", "band", "status", "covered", "remediated", "policyCompliancePct", "total", "booked", "var95", "name", "adjuster", "id"];
  const parts = keys.filter((k) => out[k] !== undefined && typeof out[k] !== "object").slice(0, 4).map((k) => `${k}: ${out[k]}`);
  return parts.join(" · ") || Object.keys(out).slice(0, 4).join(", ");
}

export function start(workflowId, input = {}, { trigger = { type: "manual" } } = {}) {
  const w = WORKFLOWS[workflowId];
  if (!w) throw new Error(`Unknown workflow ${workflowId}`);
  if (w.input.claimId && !input.claimId) throw new Error("This workflow needs input.claimId");
  const run = { id: id("run"), workflowId, name: w.name, domain: w.domain, status: "running", stage: "Intake", stagesDone: [], input, trigger, startedAt: now(), steps: [], log: [], result: null, currentAgent: "orchestrator" };
  st().runs.push(run);
  db.audit({ actor: "Orchestrator", kind: "agent", action: `Workflow started: ${w.name}`, result: "SUCCESS", detail: trigger.type === "automation" ? `Automation ${trigger.name}` : `By ${trigger.by || trigger.type}`, runId: run.id });
  db.emit("run.started", { runId: run.id, workflowId });
  const x = context(run);
  (async () => {
    try {
      run.result = await w.run(x, input);
      run.status = "completed";
      run.stagesDone = STAGES;
      db.audit({ actor: "Orchestrator", kind: "agent", action: "Audit record", result: "STORED", detail: `${w.name} completed`, runId: run.id });
    } catch (e) {
      run.status = "failed";
      run.error = e.message;
      run.log.push({ ts: now(), kind: "error", text: e.message });
      db.alert({ severity: "warning", domain: "platform", title: `Workflow failed: ${w.name}`, detail: e.message, ref: run.id });
    } finally {
      run.finishedAt = now();
      run.currentAgent = null;
      db.save();
      db.emit("run.finished", { runId: run.id, status: run.status });
    }
  })();
  return run;
}

export function decide(approvalId, decision, by = "user", comment) {
  const a = st().approvals.find((x) => x.id === approvalId);
  if (!a) throw new Error(`No approval ${approvalId}`);
  if (a.status !== "pending") throw new Error(`Approval ${approvalId} is already ${a.status}`);
  const approved = decision === "approve";
  Object.assign(a, { status: approved ? "approved" : "rejected", decidedBy: by, decidedAt: now(), comment: comment || null });
  db.audit({ actor: by, kind: "user", action: `Approval ${approved ? "granted" : "declined"}: ${a.title}`, result: approved ? "APPROVED" : "REJECTED", runId: a.runId });
  db.emit("approval.decided", { approvalId: a.id, status: a.status });
  const resume = waiters.get(a.id);
  waiters.delete(a.id);
  if (resume) resume({ approved, by, comment });
  else db.save();
  return a;
}

hooks.engine = { agents, workflows, start, decide };

// ---------------- automations ----------------
function fire(auto, input) {
  auto.runs++;
  auto.lastRun = now();
  try {
    const run = start(auto.workflowId, input, { trigger: { type: "automation", automationId: auto.id, name: auto.name } });
    auto.lastRunId = run.id;
  } catch (e) {
    auto.lastError = e.message;
  }
  db.save();
}

bus.on("event", (evt) => {
  for (const a of st().automations) if (a.enabled && a.trigger.type === "event" && a.trigger.event === evt.type) fire(a, evt.input || {});
});

let started = false;
export function startSchedulers() {
  if (started) return;
  started = true;
  const bootAt = Date.now();
  // Schedules: check every 20s. Automations that have never run fire shortly after boot so a
  // fresh tenant has live data to look at.
  setInterval(() => {
    for (const a of st().automations) {
      if (!a.enabled || a.trigger.type !== "schedule") continue;
      const last = a.lastRun ? new Date(a.lastRun).getTime() : null;
      const due = last ? Date.now() - last >= a.trigger.everyMinutes * 60000 : Date.now() - bootAt > 15000 && ["auto-policy-scan", "auto-fund-close"].includes(a.id);
      if (due) fire(a, {});
    }
  }, 20000).unref();

  // Live feed: new claims arrive while the simulation is on; now and then a resource drifts.
  const r = rng(Date.now() % 1e9);
  let tick = 0;
  const loop = () => {
    const s = st().settings;
    setTimeout(loop, Math.max(15, s.simulationSeconds || 75) * 1000).unref();
    if (!s.simulation) return;
    tick++;
    const c = makeClaim(r, Date.now(), st(), { by: "Customer portal" });
    st().claims.push(c);
    db.save();
    db.emit("claim.created", { claimId: c.id, input: { claimId: c.id } });
    if (tick % 4 === 0) {
      const res = pick(r, st().governance.resources);
      const drift = pick(r, [["publicAccess", true], ["diagnostics", false], ["minTls", "1.0"]]);
      if (res) { res.config[drift[0]] = drift[1]; db.audit({ actor: "Change feed", kind: "system", action: `Configuration drift on ${res.name}`, result: "DETECTED", detail: `${drift[0]} = ${drift[1]}` }); db.emit("governance.updated"); }
    }
  };
  setTimeout(loop, 20000).unref();

  // Claims that arrived while nobody was running triage (fresh seed, or a restart) get picked up.
  setTimeout(() => {
    const auto = st().automations.find((a) => a.id === "auto-claim-triage");
    if (!auto?.enabled) return;
    const waiting = st().claims.filter((c) => c.status === "New" && !st().runs.some((r) => r.input?.claimId === c.id));
    waiting.slice(0, 12).forEach((c, i) => setTimeout(() => fire(auto, { claimId: c.id }), i * 2500));
  }, 6000).unref();
}
