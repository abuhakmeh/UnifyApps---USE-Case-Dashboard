// Claude for the agents: written reasoning (fraud case files, executive briefs, access-review
// rationale) and the "Ask Orbit" copilot, which drives the same tool registry as the MCP server.
// Without credentials every agent falls back to deterministic templates, so the prototype
// always works end to end.
import { betaTool } from "@anthropic-ai/sdk/helpers/beta/json-schema";
import { claude, aiEnabled, MODEL, FALLBACK } from "../server/agents/claude.js";
import { TOOLS, callTool } from "./tools.js";

export { aiEnabled, MODEL };

export async function aiText({ system, prompt, fallback, effort = "low" }) {
  if (!aiEnabled()) return { text: fallback(), mode: "template" };
  try {
    const res = await claude().beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      ...FALLBACK,
      output_config: { effort },
      system,
      messages: [{ role: "user", content: prompt }],
    });
    if (res.stop_reason === "refusal") return { text: fallback(), mode: "template" };
    const text = res.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
    return text ? { text, mode: "claude" } : { text: fallback(), mode: "template" };
  } catch (e) {
    console.error("[orbit ai]", e.message);
    return { text: fallback(), mode: "template" };
  }
}

const SYSTEM = `You are Orbit, the operations copilot of an insurance and asset-management group running on UnifyApps.
You can see and act on three domains through tools: insurance claims & fraud, cloud governance (policies, resources, identities, audit trail) and an investment fund (NAV, risk, flows).
You can also list agents, start workflows, and read or decide approvals.
Rules:
- Use tools for every fact and number; never invent claims, resources or figures.
- Read before you act. Only start workflows, change statuses or decide approvals when the user clearly asks for that action.
- Keep answers short and scannable: a one-line answer first, then bullets. Quote ids (CLM-…, run-…, apr-…) so the user can click through.
- Amounts: claims are in AED, the fund is in BRL.`;

export async function copilot(question, history = []) {
  if (!aiEnabled()) return keywordCopilot(question);
  const trace = [];
  const tools = TOOLS.map((t) => betaTool({
    name: t.name,
    description: t.description,
    inputSchema: t.inputSchema,
    run: async (input) => {
      trace.push(t.name);
      try {
        const out = await callTool(t.name, input, { actor: "Orbit Copilot", kind: "agent" });
        const s = JSON.stringify(out);
        return s.length > 60000 ? s.slice(0, 60000) + "…(truncated)" : s;
      } catch (e) {
        return `Error: ${e.message}`;
      }
    },
  }));
  const final = await claude().beta.messages.toolRunner({
    model: MODEL,
    max_tokens: 16000,
    ...FALLBACK,
    max_iterations: 10,
    output_config: { effort: "low" },
    system: SYSTEM,
    tools,
    messages: [...history.slice(-8).map((m) => ({ role: m.role, content: String(m.content) })), { role: "user", content: question }],
  });
  if (final.stop_reason === "refusal") return { answer: "I can't help with that request.", tools: trace, mode: "claude" };
  return { answer: final.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim(), tools: trace, mode: "claude" };
}

// Keyword mode: answers the common questions from the tools without a model.
async function keywordCopilot(q) {
  const k = q.toLowerCase();
  const fmt = (n) => Math.round(n).toLocaleString("en");
  const ctx = { actor: "Orbit Copilot", kind: "agent" };
  const claimId = q.match(/CLM-\d+/i)?.[0];
  if (claimId) {
    const c = await callTool("claim_get", { id: claimId }, ctx);
    return { mode: "keyword", tools: ["claim_get"], answer: `**${c.id}** · ${c.claimant} · ${c.line} — ${c.incident}\n- Amount: AED ${fmt(c.amount)}\n- Status: ${c.status}${c.adjuster ? ` (adjuster ${c.adjuster})` : ""}\n- Fraud risk: ${c.risk ? `${c.risk.score} (${c.risk.band})` : "not scored yet"}${c.risk?.signals.length ? "\n- Signals: " + c.risk.signals.map((s) => s.label).join("; ") : ""}` };
  }
  if (/fraud|risk|suspicious|flag/.test(k) && !/fund|var|drawdown/.test(k)) {
    const a = await callTool("claims_analytics", {}, ctx);
    const top = await callTool("claims_list", { minRisk: 70, limit: 5 }, ctx);
    return { mode: "keyword", tools: ["claims_analytics", "claims_list"], answer: `**${a.highRisk} high-risk claims** (${a.highRiskPct}% of scored), average risk ${a.avgRisk}.\n- Confirmed fraud: ${a.confirmedFraud} claims, AED ${fmt(a.savedAmount)} saved\n- Top signal: ${a.signalCounts[0]?.label}\n\nHighest risk now:\n` + top.claims.map((c) => `- ${c.id} · ${c.claimant} · AED ${fmt(c.amount)} · risk ${c.risk} · ${c.status}`).join("\n") };
  }
  if (/claim|queue|sla|backlog/.test(k)) {
    const a = await callTool("claims_analytics", {}, ctx);
    return { mode: "keyword", tools: ["claims_analytics"], answer: `**${a.open} open claims**, AED ${fmt(a.openAmount)} exposure.\n- Straight-through (agent-decided): ${a.straightThroughPct}%\n- SLA breaches: ${a.slaBreaches}\n- Busiest line: ${[...a.byLine].sort((x, y) => y.count - x.count)[0].line}` };
  }
  if (/fund|nav|aum|var|sharpe|drawdown|cdi|portfolio/.test(k)) {
    const f = await callTool("fund_overview", {}, ctx);
    return { mode: "keyword", tools: ["fund_overview"], answer: `**${f.fund}** — net assets R$ ${(f.aum / 1e6).toFixed(1)} mi (as of ${f.asOf}).\n- Return: ${f.returnPct}% vs CDI ${f.cdiPct}% (${f.pctOfCdi}% of CDI)\n- VaR 95%: ${f.risk.var95}% · Sharpe ${f.risk.sharpe} · Max drawdown ${f.risk.maxDrawdown}%\n- Net flows: R$ ${(f.netFlow / 1e6).toFixed(1)} mi` };
  }
  if (/govern|polic|complian|resource|secure|audit|identity|access/.test(k)) {
    const g = await callTool("governance_status", {}, ctx);
    return { mode: "keyword", tools: ["governance_status"], answer: `**Policy compliance ${g.policyCompliancePct}%**, secure score ${g.secureScore}%.\n- ${g.findings.length} open findings on ${g.resources - g.healthyResources} resources\n- Open alerts: ${g.openAlerts}\n` + g.findings.slice(0, 5).map((f) => `- ${f.resource}: ${f.policy} (${f.severity})`).join("\n") };
  }
  if (/approv/.test(k)) {
    const a = await callTool("approvals_list", { status: "pending" }, ctx);
    return { mode: "keyword", tools: ["approvals_list"], answer: a.length ? `**${a.length} pending approvals:**\n` + a.map((x) => `- ${x.id} · ${x.title}`).join("\n") : "No approvals are waiting." };
  }
  return { mode: "keyword", tools: [], answer: "Claude isn't connected (no ANTHROPIC_API_KEY), so I answer in keyword mode. Ask about **claims**, **fraud**, a claim id like **CLM-24117**, **governance**, **the fund**, or **approvals**." };
}
