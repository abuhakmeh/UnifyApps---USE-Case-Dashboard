// MCP server (Model Context Protocol) exposing the Orbit tool registry, so UnifyApps (or any
// MCP client: Claude, an IDE, another agent platform) can use the same agents and workflows.
//   Streamable HTTP:  POST /mcp            (JSON-RPC 2.0, single or batch; JSON responses)
//   Legacy SSE:       GET  /mcp/sse  +  POST /mcp/messages?sessionId=…
// Auth: when ORBIT_MCP_TOKEN is set, send "Authorization: Bearer <token>" (or "x-api-key").
import express from "express";
import crypto from "node:crypto";
import { TOOLS, callTool } from "./tools.js";
import { db } from "./store.js";

const VERSIONS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const SERVER = { name: "orbit-command-center", title: "Orbit Command Center", version: "1.0.0" };
const INSTRUCTIONS = "Orbit runs insurance claims & fraud, cloud governance and an investment fund with a fleet of agents. Use the *_list / *_get / *_status tools to read, workflow_run to start an agent workflow (then workflow_run_get to follow it), and approvals_list / approval_decide for human-in-the-loop decisions. Claims amounts are AED; the fund is in BRL.";

const RESOURCES = [
  { uri: "orbit://claims/analytics", name: "Claims analytics", mimeType: "application/json", tool: "claims_analytics" },
  { uri: "orbit://claims/queue", name: "Open claims queue", mimeType: "application/json", tool: "claims_list", args: { limit: 50 } },
  { uri: "orbit://governance/status", name: "Governance posture", mimeType: "application/json", tool: "governance_status" },
  { uri: "orbit://funds/overview", name: "Fund overview", mimeType: "application/json", tool: "fund_overview" },
  { uri: "orbit://agents", name: "Agent fleet", mimeType: "application/json", tool: "agents_list" },
  { uri: "orbit://workflows", name: "Workflows", mimeType: "application/json", tool: "workflows_list" },
];
const PROMPTS = [
  { name: "triage_claim", description: "Triage one claim end to end with the agents", arguments: [{ name: "claimId", description: "Claim id, e.g. CLM-24117", required: true }], text: (a) => `Run the claim_intake_triage workflow for ${a.claimId}, follow it with workflow_run_get until it finishes or waits for approval, then summarise the outcome and the fraud signals.` },
  { name: "governance_report", description: "Summarise governance posture and fix drift", arguments: [], text: () => "Read governance_status, list the top findings by severity, then run governance_policy_scan and report compliance before and after." },
  { name: "fund_risk_check", description: "Daily fund risk check", arguments: [], text: () => "Read fund_overview and fund_risk_indicators. Report return vs CDI, VaR, drawdown and any limit breaches." },
];

const ok = (rid, result) => ({ jsonrpc: "2.0", id: rid, result });
const err = (rid, code, message) => ({ jsonrpc: "2.0", id: rid ?? null, error: { code, message } });

async function handle(msg, session) {
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") return err(msg?.id, -32600, "Invalid request");
  const { id: rid, method, params = {} } = msg;
  const isNotification = rid === undefined;
  try {
    let result;
    switch (method) {
      case "initialize": {
        const v = VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[0];
        session.client = params.clientInfo;
        result = { protocolVersion: v, capabilities: { tools: { listChanged: false }, resources: { listChanged: false }, prompts: { listChanged: false }, logging: {} }, serverInfo: SERVER, instructions: INSTRUCTIONS };
        break;
      }
      case "ping": result = {}; break;
      case "logging/setLevel": result = {}; break;
      case "tools/list":
        result = { tools: TOOLS.map((t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: { title: t.title, readOnlyHint: !!t.readOnly, destructiveHint: !t.readOnly && /revoke|reject|remediate|toggle/.test(t.name), openWorldHint: false } })) };
        break;
      case "tools/call": {
        const t = TOOLS.find((x) => x.name === params.name);
        if (!t) return err(rid, -32602, `Unknown tool: ${params.name}`);
        try {
          const out = await callTool(t.name, params.arguments || {}, { actor: `MCP: ${session.client?.name || "client"}`, kind: "mcp" });
          const structured = out && typeof out === "object" && !Array.isArray(out) ? out : { items: out };
          result = { content: [{ type: "text", text: JSON.stringify(out, null, 1) }], structuredContent: structured, isError: false };
        } catch (e) {
          result = { content: [{ type: "text", text: `Error: ${e.message}` }], isError: true };
        }
        break;
      }
      case "resources/list": result = { resources: RESOURCES.map(({ tool, args, ...r }) => r) }; break;
      case "resources/templates/list": result = { resourceTemplates: [{ uriTemplate: "orbit://claims/{id}", name: "Claim", mimeType: "application/json" }] }; break;
      case "resources/read": {
        const r = RESOURCES.find((x) => x.uri === params.uri);
        const m = String(params.uri || "").match(/^orbit:\/\/claims\/(CLM-\d+)$/i);
        if (!r && !m) return err(rid, -32002, `Resource not found: ${params.uri}`);
        const out = r ? await callTool(r.tool, r.args || {}, { actor: "MCP resource", kind: "mcp" }) : await callTool("claim_get", { id: m[1] }, { actor: "MCP resource", kind: "mcp" });
        result = { contents: [{ uri: params.uri, mimeType: "application/json", text: JSON.stringify(out) }] };
        break;
      }
      case "prompts/list": result = { prompts: PROMPTS.map(({ text, ...p }) => p) }; break;
      case "prompts/get": {
        const p = PROMPTS.find((x) => x.name === params.name);
        if (!p) return err(rid, -32602, `Unknown prompt: ${params.name}`);
        result = { description: p.description, messages: [{ role: "user", content: { type: "text", text: p.text(params.arguments || {}) } }] };
        break;
      }
      case "completion/complete": result = { completion: { values: [], total: 0, hasMore: false } }; break;
      default:
        if (method.startsWith("notifications/")) return null;
        return isNotification ? null : err(rid, -32601, `Method not found: ${method}`);
    }
    return isNotification ? null : ok(rid, result);
  } catch (e) {
    return isNotification ? null : err(rid, -32603, e.message);
  }
}

async function dispatch(body, session) {
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => handle(m, session)))).filter(Boolean);
    return out.length ? out : null;
  }
  return handle(body, session);
}

export function mcpRouter() {
  const r = express.Router();
  const TOKEN = process.env.ORBIT_MCP_TOKEN || "";
  const sessions = new Map(); // streamable-http session info
  const sse = new Map(); // legacy SSE: sessionId -> res

  r.use((req, res, next) => {
    res.set({ "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "Content-Type, Authorization, x-api-key, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID", "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS", "Access-Control-Expose-Headers": "Mcp-Session-Id" });
    if (req.method === "OPTIONS") return res.sendStatus(204);
    if (!TOKEN) return next();
    const given = String(req.get("authorization") || "").replace(/^Bearer\s+/i, "") || String(req.get("x-api-key") || "") || String(req.query.token || "");
    const a = Buffer.from(given), b = Buffer.from(TOKEN);
    if (a.length === b.length && crypto.timingSafeEqual(a, b)) return next();
    res.set("WWW-Authenticate", 'Bearer realm="orbit-mcp"');
    return res.status(401).json(err(null, -32001, "Unauthorized: send Authorization: Bearer <ORBIT_MCP_TOKEN>"));
  });

  // ---- Streamable HTTP ----
  r.post("/", express.json({ limit: "4mb" }), async (req, res) => {
    let sid = req.get("mcp-session-id");
    const isInit = (Array.isArray(req.body) ? req.body : [req.body]).some((m) => m?.method === "initialize");
    if (isInit || !sid || !sessions.has(sid)) {
      sid = isInit || !sid ? crypto.randomUUID() : sid;
      sessions.set(sid, { createdAt: Date.now() });
      if (sessions.size > 5000) sessions.delete(sessions.keys().next().value);
    }
    res.set("Mcp-Session-Id", sid);
    const out = await dispatch(req.body, sessions.get(sid));
    if (!out) return res.status(202).end();
    res.json(out);
  });
  r.get("/", (req, res) => {
    // No server-initiated stream on the streamable endpoint; browsers get a friendly pointer.
    if (String(req.get("accept") || "").includes("text/event-stream")) return res.status(405).set("Allow", "POST, DELETE").end();
    res.json({ server: SERVER, transport: "streamable-http", endpoint: req.originalUrl, legacySse: `${req.baseUrl}/sse`, tools: TOOLS.length, auth: TOKEN ? "bearer" : "none" });
  });
  r.delete("/", (req, res) => { sessions.delete(req.get("mcp-session-id")); res.status(200).end(); });

  // ---- Legacy HTTP+SSE ----
  r.get("/sse", (req, res) => {
    const sid = crypto.randomUUID();
    res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
    res.flushHeaders();
    const q = TOKEN && req.query.token ? `&token=${encodeURIComponent(req.query.token)}` : "";
    res.write(`event: endpoint\ndata: ${req.baseUrl}/messages?sessionId=${sid}${q}\n\n`);
    const s = { res, info: {} };
    sse.set(sid, s);
    const ka = setInterval(() => res.write(": keep-alive\n\n"), 20000);
    req.on("close", () => { clearInterval(ka); sse.delete(sid); });
  });
  r.post("/messages", express.json({ limit: "4mb" }), async (req, res) => {
    const s = sse.get(String(req.query.sessionId));
    if (!s) return res.status(404).json(err(null, -32000, "Unknown session"));
    res.status(202).end();
    const out = await dispatch(req.body, s.info);
    if (out) s.res.write(`event: message\ndata: ${JSON.stringify(out)}\n\n`);
  });

  return r;
}

export const mcpInfo = () => ({ server: SERVER, tools: TOOLS.map((t) => ({ name: t.name, title: t.title, domain: t.domain, readOnly: !!t.readOnly, description: t.description })), resources: RESOURCES.map(({ tool, args, ...x }) => x), prompts: PROMPTS.map(({ text, ...p }) => p), auth: Boolean(process.env.ORBIT_MCP_TOKEN), calls: db.state.audit.filter((a) => a.kind === "mcp").length });
