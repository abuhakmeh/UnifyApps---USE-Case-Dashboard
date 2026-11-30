# Orbit Command Center

A working prototype built from three dashboard designs (insurance claims, a governance control plane and a fund dashboard). A governed fleet of agents runs it, with workflows, automations and human approvals, and everything is exposed over **MCP** so UnifyApps can use it as a custom MCP server.

| Where | What |
|---|---|
| `/orbit#/claims` | Claims queue, AI fraud scoring, analytics, alerts, and a claim drawer with signals, coverage, history, link analysis and decisions. **New claim** starts the intake & triage workflow. |
| `/orbit#/governance` | Control plane: compliance by domain, a live 5-stage workflow, tool calls, the orchestrator, the audit log, documents, data-protection posture, the agent fleet, governance rails, findings (one-click remediation), policies, identities. |
| `/orbit#/funds` | Net assets, return vs CDI and IMA-B, quota, investors, exposure, composition, risk indicators with mandate limits, indexers, flows, highlights, close report. **Run daily close** and **Stress test** buttons. |
| `/orbit#/agents` | 9 agents, 6 workflows, every run. A run drawer shows each step, the agent notes, the result and the audit trail. |
| `/orbit#/automations` | Event and schedule rules, the live claim feed, payout authority, the high-risk threshold, prod-approval policy, and a demo reset. |
| `/orbit#/inbox` | Pending approvals, alerts and decision history. |
| `/orbit#/connect` | MCP endpoint, UnifyApps registration steps, a handshake test and the tool catalogue. |
| `/mcp` | MCP server: Streamable HTTP (`POST /mcp`) plus legacy SSE (`GET /mcp/sse`). 36 tools, 6 resources, 3 prompts. |

## How it works

```
             ┌──────────── UnifyApps / any MCP client ───────────┐
             │                POST /mcp  (bearer)                 │
             └──────────────────────────┬─────────────────────────┘
UI (/orbit) ── REST /orbit/api ──┐      │
Copilot (Claude + tools) ────────┼──► Tool registry (tools.js) ◄── Agents (engine.js)
Automations (events, schedules) ─┘      │                         Intake → Plan → Execute → Validate → Deliver
                                        ▼
                          State + audit trail (data/orbit.json)
```

* **One tool registry** (`tools.js`) serves the MCP server, the agents, the copilot and the UI, so every surface behaves the same.
* **Governance rails:** before every tool call the engine runs a policy check (is the tool in this agent's role?) and an access check (data classification), then makes the call and writes the result. Each step is audited (PASS / ALLOWED / SUCCESS / STORED / DENIED). MCP calls are audited as `MCP: <client>`.
* **Human in the loop:** payouts above the agent's authority, production remediations and access revocations pause the run until someone approves in the UI, in the claim or run drawer, or through the `approval_decide` MCP tool.
* **Automations chain workflows:** `claim.created` → triage → `claim.flagged` → fraud investigation, and `fund.limit_breach` → executive brief. Policy scans run hourly, the access review weekly and the fund close daily.
* **Claude:** with `ANTHROPIC_API_KEY` set, Claude writes the fraud case files, the access-review rationale and the executive briefs, and drives **Ask Orbit** through the same tools. Without a key, everything still works with rules and templates.

## Run

```bash
npm install
npm run orbit                 # http://localhost:8790/orbit  ·  MCP at http://localhost:8790/mcp
```

The main server (`npm start`) also mounts Orbit, so one deployment serves both apps. Settings: `ORBIT_MCP_TOKEN` (bearer token for `/mcp`), `ORBIT_STEP_MS` (pause between agent steps, default 450 ms), `ANTHROPIC_API_KEY`, `DATA_DIR`.

## Register on UnifyApps

1. Deploy the app somewhere public (the Render blueprint in this repo generates `ORBIT_MCP_TOKEN`). UnifyApps can't reach `localhost`.
2. In UnifyApps, go to **MCP Servers → Custom → Add**. Name: *Orbit Command Center*. Transport: **Streamable HTTP**. URL: `https://<your-host>/mcp`. If only SSE is offered, use `https://<your-host>/mcp/sse`.
3. Auth: header `Authorization: Bearer <ORBIT_MCP_TOKEN>` (`x-api-key` also works).
4. Discover the tools, then attach them to a UnifyApps agent or use them as workflow steps. The `/orbit#/connect` page has a handshake test.
