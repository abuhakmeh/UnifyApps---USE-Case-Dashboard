// Mounts Orbit into an Express app: UI at /orbit, REST at /orbit/api, MCP at /mcp.
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db, bus } from "./store.js";
import { callTool, toolByName, ToolError } from "./tools.js";
import { agents, workflows, startSchedulers } from "./engine.js";
import { copilot, aiEnabled, MODEL } from "./ai.js";
import { mcpRouter, mcpInfo } from "./mcp.js";
import { slaDays } from "./domain.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const UI = { actor: "Operator", kind: "user" };

export function mountOrbit(app) {
  const api = express.Router();
  api.use(express.json({ limit: "2mb" }));
  const st = () => db.state;
  const wrap = (fn) => async (req, res) => {
    try { res.json(await fn(req)); }
    catch (e) { res.status(e instanceof ToolError || /^(Unknown|No |This workflow|Approval)/.test(e.message) ? 400 : 500).json({ error: e.message }); }
  };

  api.get("/bootstrap", wrap(() => ({
    ai: aiEnabled(), model: aiEnabled() ? MODEL : null, settings: st().settings,
    counts: { approvals: st().approvals.filter((a) => a.status === "pending").length, alerts: st().alerts.filter((a) => a.status === "open").length, notifications: st().notifications.filter((n) => !n.read).length, running: st().runs.filter((r) => ["running", "waiting_approval"].includes(r.status)).length },
    mcpAuth: Boolean(process.env.ORBIT_MCP_TOKEN),
  })));

  api.get("/view/claims", wrap(async () => {
    const analytics = await callTool("claims_analytics", {}, UI);
    const claims = [...st().claims].reverse().slice(0, 250).map((c) => ({ id: c.id, claimant: c.claimant, line: c.line, incident: c.incident, amount: c.amount, status: c.status, risk: c.risk?.score ?? null, band: c.risk?.band ?? null, signals: c.risk?.signals.length ?? 0, adjuster: c.adjuster, channel: c.channel, submittedAt: c.submittedAt, sla: ["Approved", "Rejected", "Paid"].includes(c.status) ? null : slaDays(c) }));
    const runs = [...st().runs].reverse().filter((r) => r.domain === "claims").slice(0, 8).map(({ log, steps, ...r }) => r);
    const alerts = [...st().alerts].reverse().filter((a) => a.domain === "claims").slice(0, 8);
    return { analytics, claims, runs, alerts };
  }));
  api.get("/claims/:id", wrap(async (req) => {
    const c = await callTool("claim_get", { id: req.params.id }, UI);
    const related = await callTool("claims_related", { id: c.id }, UI);
    const runs = st().runs.filter((r) => r.input?.claimId === c.id).map(({ log, ...r }) => r).reverse();
    const docs = st().documents.filter((d) => d.name.includes(c.id)).map(({ content, ...d }) => d);
    const approvals = st().approvals.filter((a) => a.ref === c.id).reverse();
    return { claim: c, related, runs, docs, approvals };
  }));

  api.get("/view/governance", wrap(async () => {
    const status = await callTool("governance_status", {}, UI);
    const policies = await callTool("policies_list", {}, UI);
    const rev = [...st().runs].reverse();
    const live = rev.find((r) => ["running", "waiting_approval"].includes(r.status) && r.domain === "governance") || rev.find((r) => r.domain === "governance") || rev.find((r) => r.status === "running") || rev[0] || null;
    return {
      status, policies,
      identities: st().governance.identities,
      audit: [...st().audit].reverse().slice(0, 60),
      documents: [...st().documents].reverse().slice(0, 8).map(({ content, ...d }) => d),
      agents: agents(),
      live,
      recentActivity: [...st().audit].reverse().filter((a) => a.kind === "user" || /Workflow started|Approval/.test(a.action)).slice(0, 6),
      alerts: [...st().alerts].reverse().filter((a) => a.status === "open").slice(0, 10),
    };
  }));

  api.get("/view/funds", wrap(async (req) => {
    const days = Number(req.query.days || 66);
    const overview = await callTool("fund_overview", { days }, UI);
    const risk = await callTool("fund_risk_indicators", { days }, UI);
    const runs = [...st().runs].reverse().filter((r) => r.domain === "funds").slice(0, 5).map(({ log, steps, ...r }) => r);
    const reports = [...st().documents].reverse().filter((d) => /Daily Close|Executive Brief/.test(d.name)).slice(0, 3).map(({ content, ...d }) => d);
    return { overview, risk, runs, reports };
  }));

  api.get("/view/agents", wrap(() => ({
    agents: agents(), workflows: workflows(),
    runs: [...st().runs].reverse().slice(0, 60).map(({ log, steps, ...r }) => ({ ...r, steps: steps.length, failed: steps.some((s) => s.status === "failed" || s.status === "denied") })),
  })));
  api.get("/runs/:id", wrap((req) => { const r = st().runs.find((x) => x.id === req.params.id); if (!r) throw new ToolError("No such run"); return { run: r, audit: st().audit.filter((a) => a.runId === r.id) }; }));
  api.get("/view/automations", wrap(() => ({ automations: st().automations, workflows: workflows(), settings: st().settings })));
  api.get("/view/inbox", wrap(() => ({
    approvals: [...st().approvals].reverse().slice(0, 80),
    alerts: [...st().alerts].reverse().slice(0, 80),
    notifications: [...st().notifications].reverse().slice(0, 60),
  })));
  api.get("/documents/:id", wrap((req) => { const d = st().documents.find((x) => x.id === req.params.id); if (!d) throw new ToolError("No such document"); return d; }));
  api.post("/notifications/read", wrap(() => { st().notifications.forEach((n) => (n.read = true)); db.save(); db.emit("notification"); return { ok: true }; }));
  api.get("/mcp-info", wrap(() => mcpInfo()));

  // Any tool, from the UI (same code path as MCP and the agents).
  api.post("/tools/:name", wrap(async (req) => {
    if (!toolByName.has(req.params.name)) throw new ToolError(`Unknown tool ${req.params.name}`);
    return callTool(req.params.name, req.body?.args || {}, { actor: req.body?.actor || "Operator", kind: "user" });
  }));

  api.put("/settings", wrap((req) => {
    const s = st().settings;
    const b = req.body || {};
    if (typeof b.simulation === "boolean") s.simulation = b.simulation;
    if (Number.isFinite(b.simulationSeconds)) s.simulationSeconds = Math.min(3600, Math.max(15, b.simulationSeconds));
    if (Number.isFinite(b.autoApproveLimit)) s.autoApproveLimit = Math.max(0, b.autoApproveLimit);
    if (Number.isFinite(b.highRiskThreshold)) s.highRiskThreshold = Math.min(99, Math.max(1, b.highRiskThreshold));
    if (typeof b.humanApprovalForProdRemediation === "boolean") s.humanApprovalForProdRemediation = b.humanApprovalForProdRemediation;
    db.save();
    db.emit("settings.updated");
    return s;
  }));
  api.put("/automations/:id", wrap((req) => {
    const a = st().automations.find((x) => x.id === req.params.id);
    if (!a) throw new ToolError("No such automation");
    const b = req.body || {};
    if (typeof b.enabled === "boolean") a.enabled = b.enabled;
    if (a.trigger.type === "schedule" && Number.isFinite(b.everyMinutes)) a.trigger.everyMinutes = Math.max(1, b.everyMinutes);
    db.save();
    db.emit("automation.updated");
    return a;
  }));
  api.post("/automations/:id/run", wrap(async (req) => {
    const a = st().automations.find((x) => x.id === req.params.id);
    if (!a) throw new ToolError("No such automation");
    const input = a.workflowId.startsWith("claim") || a.workflowId === "fraud_investigation"
      ? { claimId: [...st().claims].reverse().find((c) => (a.workflowId === "fraud_investigation" ? c.risk?.score >= 70 : c.status === "New"))?.id || st().claims.at(-1).id }
      : {};
    return callTool("workflow_run", { workflowId: a.workflowId, input }, { actor: "Operator", kind: "user" });
  }));
  api.post("/copilot", wrap(async (req) => {
    const q = String(req.body?.question || "").trim();
    if (!q) throw new ToolError("Ask a question");
    return copilot(q.slice(0, 4000), Array.isArray(req.body?.history) ? req.body.history : []);
  }));
  api.post("/reset", wrap(() => { db.reset(); return { ok: true }; }));

  // Live event stream for the UI.
  api.get("/stream", (req, res) => {
    res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
    res.flushHeaders();
    res.write("retry: 3000\n\n");
    const on = (evt) => res.write(`data: ${JSON.stringify({ type: evt.type, ts: evt.ts, runId: evt.runId, claimId: evt.claimId, status: evt.status, alert: evt.alert && { title: evt.alert.title, severity: evt.alert.severity }, approval: evt.approval && { id: evt.approval.id, title: evt.approval.title }, notification: evt.notification && { text: evt.notification.text } })}\n\n`);
    bus.on("event", on);
    const ka = setInterval(() => res.write(": ka\n\n"), 20000);
    req.on("close", () => { bus.off("event", on); clearInterval(ka); });
  });

  api.use((_req, res) => res.status(404).json({ error: "Unknown endpoint" }));

  app.use("/orbit/api", api);
  app.use("/mcp", mcpRouter());
  app.use("/orbit", express.static(path.join(here, "public"), { maxAge: "5m" }));
  app.get(/^\/orbit(\/.*)?$/, (_req, res) => res.sendFile(path.join(here, "public", "index.html")));
  startSchedulers();
}
