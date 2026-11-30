import { lineChart, barChart, donut, gauge, hbars, sparkline, legend, SERIES } from "./charts.js";

// ---------------- helpers ----------------
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const h = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const nf = new Intl.NumberFormat("en");
const n0 = (v) => nf.format(Math.round(v ?? 0));
const aed = (v) => `AED ${n0(v)}`;
const compact = (v) => (Math.abs(v) >= 1e9 ? (v / 1e9).toFixed(2) + "B" : Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1) + "M" : Math.abs(v) >= 1e3 ? (v / 1e3).toFixed(0) + "K" : String(Math.round(v)));
const brl = (v) => `R$ ${compact(v)}`;
const pct = (v, d = 1) => `${(v ?? 0).toFixed(d)}%`;
const signed = (v, d = 2) => `${v > 0 ? "+" : ""}${(v ?? 0).toFixed(d)}%`;
const ago = (iso) => { if (!iso) return "—"; const s = (Date.now() - new Date(iso)) / 1000; return s < 60 ? "just now" : s < 3600 ? `${Math.floor(s / 60)}m ago` : s < 86400 ? `${Math.floor(s / 3600)}h ago` : `${Math.floor(s / 86400)}d ago`; };
const time = (iso) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
const day = (iso) => new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
const dur = (a, b) => { const s = Math.round(((b ? new Date(b) : new Date()) - new Date(a)) / 1000); return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`; };

const api = {
  async req(method, url, body) {
    const r = await fetch(`/orbit/api${url}`, { method, headers: body ? { "content-type": "application/json" } : {}, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
    return j;
  },
  get: (u) => api.req("GET", u),
  post: (u, b) => api.req("POST", u, b || {}),
  put: (u, b) => api.req("PUT", u, b),
  tool: (name, args) => api.req("POST", `/tools/${name}`, { args }),
};

const ICON = {
  claims: "M4 4h16v4H4zM4 10h10v10H4zM16 10h4v10h-4z",
  shield: "M12 3l8 3v6c0 5-3.5 8.5-8 9-4.5-.5-8-4-8-9V6z",
  funds: "M4 19V9M10 19V5M16 19v-7M22 19H2",
  agents: "M12 3a4 4 0 110 8 4 4 0 010-8zM4 21a8 8 0 0116 0",
  bolt: "M13 2L4 14h7l-1 8 9-12h-7z",
  inbox: "M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5",
  plug: "M9 2v6M15 2v6M7 8h10v4a5 5 0 01-10 0zM12 17v5",
  bell: "M6 8a6 6 0 1112 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 004 0",
  check: "M5 12l5 5L20 7",
  x: "M6 6l12 12M18 6L6 18",
  search: "M11 4a7 7 0 110 14 7 7 0 010-14zM21 21l-5-5",
  spark: "M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z",
  play: "M7 4l13 8-13 8z",
  plus: "M12 5v14M5 12h14",
  user: "M12 3a4 4 0 110 8 4 4 0 010-8zM4 21a8 8 0 0116 0",
  lock: "M6 11h12v10H6zM8 11V7a4 4 0 018 0v4",
  globe: "M12 3a9 9 0 110 18 9 9 0 010-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
  doc: "M6 2h9l5 5v15H6zM14 2v6h6",
  chart: "M4 20V10M10 20V4M16 20v-8M22 20H2",
  database: "M12 3c5 0 8 1.5 8 3s-3 3-8 3-8-1.5-8-3 3-3 8-3zM4 6v12c0 1.5 3 3 8 3s8-1.5 8-3V6M4 12c0 1.5 3 3 8 3s8-1.5 8-3",
  scale: "M12 3v18M5 7h14M5 7l-3 7h6zM19 7l-3 7h6z",
  orbit: "M12 9a3 3 0 110 6 3 3 0 010-6zM3 12c0-3 4-5 9-5s9 2 9 5-4 5-9 5-9-2-9-5z",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 110 6 3 3 0 010-6z",
  audit: "M9 2h6v4H9zM5 4h4M15 4h4v18H5V4M9 12h6M9 16h4",
  net: "M12 3a9 9 0 110 18 9 9 0 010-18zM3 12h18",
  money: "M3 6h18v12H3zM12 9a3 3 0 110 6 3 3 0 010-6z",
  users: "M9 4a4 4 0 110 8 4 4 0 010-8zM2 21a7 7 0 0114 0M17 4a4 4 0 010 8M22 21a7 7 0 00-5-6.7",
  target: "M12 3a9 9 0 110 18 9 9 0 010-18zM12 8a4 4 0 110 8 4 4 0 010-8z",
  clock: "M12 3a9 9 0 110 18 9 9 0 010-18zM12 7v5l3 3",
  refresh: "M20 11a8 8 0 10-2.3 5.7M20 4v7h-7",
  copy: "M8 8h12v12H8zM4 4h12v4M4 4v12h4",
};
const ic = (k, extra = "") => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" ${extra}><path d="${ICON[k] || ICON.spark}"/></svg>`;

const STATUS_TONE = { New: "info", Triage: "info", Investigating: "critical", "Pending approval": "warning", Approved: "good", Paid: "good", Rejected: "neutral", running: "info", waiting_approval: "warning", completed: "good", failed: "critical", interrupted: "neutral", pending: "warning", approved: "good", rejected: "critical", expired: "neutral", open: "critical", acknowledged: "warning", resolved: "good", success: "good", denied: "critical", waiting: "warning" };
const pill = (s, label) => `<span class="pill ${STATUS_TONE[s] || "neutral"}">${h(label || String(s).replace("_", " "))}</span>`;
const sevPill = (s) => `<span class="pill ${s === "critical" ? "critical" : s === "serious" ? "serious" : s === "warning" ? "warning" : "info"}">${h(s)}</span>`;
const riskBadge = (score, band) => `<span class="risk ${band || "None"}" title="${band ? `${band} risk` : "Not scored"}">${score ?? "—"}</span>`;
const avatar = (name) => { const ini = String(name).split(/\s+/).map((w) => w[0]).slice(0, 2).join(""); let k = 0; for (const c of name) k = (k * 31 + c.charCodeAt(0)) % 8; return `<span class="avatar" style="background:${SERIES[k]}">${h(ini)}</span>`; };

function md(text) {
  const lines = h(text).split("\n");
  let out = "", list = false, table = [];
  const inline = (s) => s.replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\b((?:CLM|run|apr|doc|res|alr)-[a-z0-9]+)\b/gi, '<a href="#" data-ref="$1">$1</a>');
  const flushTable = () => {
    if (!table.length) return;
    const rows = table.filter((r) => !/^\s*\|?[\s:|-]+\|?\s*$/.test(r));
    out += "<table>" + rows.map((r, i) => `<tr>${r.split("|").slice(1, -1).map((c) => (i === 0 ? `<th>${inline(c.trim())}</th>` : `<td>${inline(c.trim())}</td>`)).join("")}</tr>`).join("") + "</table>";
    table = [];
  };
  for (const l of lines) {
    if (/^\s*\|/.test(l)) { table.push(l); continue; } else flushTable();
    if (/^\s*[-*] /.test(l)) { if (!list) { out += "<ul>"; list = true; } out += `<li>${inline(l.replace(/^\s*[-*] /, ""))}</li>`; continue; }
    if (list) { out += "</ul>"; list = false; }
    const m = l.match(/^(#{1,3}) (.*)/);
    if (m) out += `<h3>${inline(m[2])}</h3>`;
    else if (l.trim()) out += `<p>${inline(l)}</p>`;
  }
  flushTable();
  if (list) out += "</ul>";
  return `<div class="md">${out}</div>`;
}

// ---------------- app state ----------------
const S = { boot: null, view: null, mounted: null, claimsFilter: { status: "open", line: "", q: "" }, fundDays: 66, govCat: null, chat: [], drawer: null, knownClaims: new Set() };
const VIEWS = {};
const NAV = [
  ["claims", "Claims", "claims", "Insurance claims management · AI triage & fraud detection"],
  ["governance", "Governance", "shield", "Governance control plane · secure, compliant, observable, automated"],
  ["funds", "Funds", "funds", "Fund dashboard · consolidated portfolio and key indicators"],
  ["agents", "Agents & Workflows", "agents", "The agent fleet, multi-stage workflows and every run"],
  ["automations", "Automations", "bolt", "Event and schedule triggers that start workflows"],
  ["inbox", "Inbox", "inbox", "Approvals, alerts and notifications"],
  ["connect", "Connect (MCP)", "plug", "Use these agents and tools from UnifyApps and any MCP client"],
];

function shell() {
  document.body.innerHTML = `
  <div class="shell">
    <aside class="side">
      <div class="brand"><div class="brand-mark"><span></span></div><div>Orbit<small>COMMAND CENTER</small></div></div>
      <div class="nav-label">Workspaces</div>
      <nav class="nav">${NAV.map(([id, label, icon]) => `<a href="#/${id}" data-nav="${id}">${ic(icon)}<span>${label}</span>${id === "inbox" ? '<span class="badge hidden" id="nav-inbox"></span>' : ""}</a>`).join("")}</nav>
      <div class="side-foot"><div class="row">${ic("plug", 'style="width:16px;height:16px"')}<b>MCP server</b></div><div class="mono" style="margin-top:6px;overflow-wrap:anywhere">${h(location.origin)}/mcp</div><div id="side-ai" style="margin-top:8px"></div></div>
    </aside>
    <div class="main">
      <header class="top">
        <div><h1 id="title"></h1><div class="sub" id="subtitle"></div></div>
        <div class="spacer"></div>
        <label class="search">${ic("search", 'style="width:16px;height:16px;color:var(--muted)"')}<input id="q" type="text" placeholder="Search claims, e.g. CLM-24117" aria-label="Search claims"/></label>
        <button class="chip hide-sm" id="sim-chip" title="Toggle the live claim feed"></button>
        <div style="position:relative"><button class="icon-btn" id="bell" aria-label="Notifications">${ic("bell")}<span class="badge dot hidden" id="bell-n"></span></button><div class="dropdown hidden" id="bell-dd"></div></div>
        <button class="btn primary" id="ask">${ic("spark")}Ask Orbit</button>
      </header>
      <main class="content" id="content"></main>
    </div>
  </div>
  <div class="toasts" id="toasts"></div>`;
  $("#q").addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    const v = e.target.value.trim();
    if (/^CLM-\d+$/i.test(v)) return openClaim(v.toUpperCase());
    S.claimsFilter = { status: "", line: "", q: v };
    if (S.view === "claims") { S.mounted = null; route(); } else location.hash = "#/claims";
  });
  $("#ask").onclick = openCopilot;
  $("#sim-chip").onclick = async () => { await api.put("/settings", { simulation: !S.boot.settings.simulation }); await refreshBoot(); };
  $("#bell").onclick = toggleBell;
  document.addEventListener("click", (e) => {
    const a = e.target.closest("[data-ref]");
    if (a) { e.preventDefault(); openRef(a.dataset.ref); }
    if (!e.target.closest("#bell") && !e.target.closest("#bell-dd")) $("#bell-dd")?.classList.add("hidden");
  });
}

function openRef(ref) {
  if (/^CLM-/i.test(ref)) return openClaim(ref.toUpperCase());
  if (/^run-/.test(ref)) return openRun(ref);
  if (/^doc-/.test(ref)) return openDoc(ref);
  if (/^apr-/.test(ref)) { location.hash = "#/inbox"; return; }
}

async function refreshBoot() {
  S.boot = await api.get("/bootstrap");
  const c = S.boot.counts;
  const ib = $("#nav-inbox"); ib.textContent = c.approvals + c.alerts; ib.classList.toggle("hidden", !(c.approvals + c.alerts));
  const bn = $("#bell-n"); bn.textContent = c.notifications; bn.classList.toggle("hidden", !c.notifications);
  const sim = S.boot.settings.simulation;
  $("#sim-chip").className = `chip hide-sm ${sim ? "on" : ""}`;
  $("#sim-chip").innerHTML = `<span style="width:7px;height:7px;border-radius:50%;background:${sim ? "var(--good)" : "var(--faint)"}"></span>Live feed ${sim ? "on" : "off"}`;
  $("#side-ai").innerHTML = S.boot.ai ? `<span class="pill good">Claude · ${h(S.boot.model)}</span>` : `<span class="pill neutral" title="Set ANTHROPIC_API_KEY to let the agents write with Claude">Rules & templates mode</span>`;
}

async function toggleBell() {
  const dd = $("#bell-dd");
  if (!dd.classList.contains("hidden")) return dd.classList.add("hidden");
  const d = await api.get("/view/inbox");
  dd.innerHTML = `<div class="row" style="padding:8px 0"><b>Notifications</b><span class="spacer"></span><button class="btn sm ghost" id="mark-read">Mark all read</button></div>` + (d.notifications.length ? `<div class="list">${d.notifications.slice(0, 25).map((n) => `<div class="li ${n.ref ? "click" : ""}" ${n.ref ? `data-ref="${h(n.ref)}"` : ""}><div class="ic">${ic(n.read ? "check" : "bell")}</div><div class="grow"><div class="t1" style="white-space:normal">${h(n.text)}</div><div class="t2">${ago(n.ts)}</div></div></div>`).join("")}</div>` : '<div class="empty">Nothing yet.</div>');
  dd.classList.remove("hidden");
  $("#mark-read").onclick = async () => { await api.post("/notifications/read"); refreshBoot(); dd.classList.add("hidden"); };
}

function toast(text, tone = "", ref) {
  const t = document.createElement("div");
  t.className = `toast ${tone}`;
  t.innerHTML = text;
  if (ref) t.onclick = () => openRef(ref);
  $("#toasts").appendChild(t);
  setTimeout(() => t.remove(), 6000);
  while ($("#toasts").children.length > 4) $("#toasts").firstChild.remove();
}
const fail = (e) => toast(`<b>Something went wrong.</b> ${h(e.message)}`, "critical");

// ---------------- routing & live refresh ----------------
function route() {
  const v = (location.hash.match(/^#\/(\w+)/) || [])[1] || "claims";
  const meta = NAV.find((n) => n[0] === v) || NAV[0];
  S.view = meta[0];
  $$("[data-nav]").forEach((a) => a.classList.toggle("on", a.dataset.nav === S.view));
  $("#title").textContent = { claims: "Insurance Claims Management", governance: "Governance Control Plane", funds: "Fund Dashboard" }[S.view] || meta[1];
  $("#subtitle").textContent = meta[3];
  if (S.mounted !== S.view) { $("#content").innerHTML = ""; VIEWS[S.view].mount($("#content")); S.mounted = S.view; scrollTo(0, 0); }
  load();
}
let loading = false, again = false;
async function load() {
  if (loading) { again = true; return; }
  loading = true;
  try { await VIEWS[S.view].load(); } catch (e) { console.error(e); } finally {
    loading = false;
    if (again) { again = false; load(); }
  }
}
let refreshT;
function scheduleRefresh() { clearTimeout(refreshT); refreshT = setTimeout(() => { load(); refreshBoot(); if (S.drawer?.reload) S.drawer.reload(); }, 700); }

function live() {
  const es = new EventSource("/orbit/api/stream");
  es.onmessage = (m) => {
    const e = JSON.parse(m.data);
    if (e.type === "alert.raised" && e.alert) toast(`<b>${h(e.alert.severity === "critical" ? "Critical alert" : "Alert")}</b> · ${h(e.alert.title)}`, e.alert.severity);
    if (e.type === "approval.requested" && e.approval) toast(`<b>Approval needed</b> · ${h(e.approval.title)}`, "serious", e.approval.id);
    if (e.type === "claim.created" && e.claimId) toast(`<b>New claim ${h(e.claimId)}</b> received — intake agent is on it`, "", e.claimId);
    if (e.type === "run.finished" && e.status === "failed") toast(`<b>Workflow failed</b> · ${h(e.runId)}`, "critical", e.runId);
    if (e.type !== "audit") scheduleRefresh();
    else if (S.view === "governance" || S.drawer?.runId) scheduleRefresh();
  };
}

// ---------------- drawers & modals ----------------
function drawer(title, bodyHtml, { actions = "", onClose } = {}) {
  closeDrawer();
  const wrap = document.createElement("div");
  wrap.id = "drawer";
  wrap.innerHTML = `<div class="scrim"></div><aside class="drawer" role="dialog" aria-label="${h(title)}"><div class="dh"><h2>${title}</h2><span class="spacer"></span>${actions}<button class="icon-btn" data-close aria-label="Close">${ic("x")}</button></div><div class="db">${bodyHtml}</div></aside>`;
  document.body.appendChild(wrap);
  const close = () => { closeDrawer(); onClose?.(); };
  wrap.querySelector(".scrim").onclick = close;
  wrap.querySelector("[data-close]").onclick = close;
  document.addEventListener("keydown", escClose);
  return wrap;
}
function escClose(e) { if (e.key === "Escape") closeDrawer(); }
function closeDrawer() { $("#drawer")?.remove(); $("#modal")?.remove(); S.drawer = null; document.removeEventListener("keydown", escClose); }
function modal(title, bodyHtml) {
  $("#modal")?.remove();
  const wrap = document.createElement("div");
  wrap.id = "modal";
  wrap.innerHTML = `<div class="scrim" style="z-index:41"></div><div class="modal" role="dialog" aria-label="${h(title)}"><h2>${h(title)}</h2>${bodyHtml}</div>`;
  document.body.appendChild(wrap);
  wrap.querySelector(".scrim").onclick = () => wrap.remove();
  wrap.querySelectorAll("[data-cancel]").forEach((b) => (b.onclick = () => wrap.remove()));
  return wrap;
}

async function runWorkflow(workflowId, input = {}, open = true) {
  try {
    const r = await api.tool("workflow_run", { workflowId, input });
    toast(`<b>Workflow started</b> · ${h(r.runId)}`, "good", r.runId);
    if (open) openRun(r.runId);
    return r;
  } catch (e) { fail(e); }
}

// ---------------- CLAIMS ----------------
VIEWS.claims = {
  mount(el) {
    el.innerHTML = `
    <div class="grid g6" id="c-kpis"></div>
    <div class="grid stack-md" style="grid-template-columns:minmax(0,1fr) 340px">
      <section class="card">
        <div class="hd row wrap"><h2>Claims queue</h2><span class="sub" id="c-count"></span><span class="spacer"></span>
          <div class="seg" id="c-status">${[["open", "Open"], ["", "All"], ["Investigating", "Investigating"], ["Pending approval", "Approval"], ["Approved", "Approved"]].map(([v, l]) => `<button data-v="${v}">${l}</button>`).join("")}</div>
          <select id="c-line" aria-label="Line of business"><option value="">All lines</option>${["Motor", "Property", "Health", "Travel", "Life", "Marine"].map((l) => `<option>${l}</option>`).join("")}</select>
          <button class="btn primary" id="c-new">${ic("plus")}New claim</button>
        </div>
        <div class="table-wrap" style="max-height:560px" id="c-table"></div>
      </section>
      <section class="card glow">
        <div class="hd"><h2>Fraud detection</h2><span class="spacer"></span><span class="pill info">AI risk scoring</span></div>
        <div class="row" style="align-items:center;gap:14px"><div id="c-gauge" style="flex:1"></div><div id="c-fraud-stats" class="list" style="flex:1"></div></div>
        <div class="eyebrow" style="margin:14px 0 6px">Top fraud signals</div>
        <div id="c-signals"></div>
      </section>
    </div>
    <div class="grid stack-md" style="grid-template-columns:minmax(0,1.25fr) minmax(0,1fr) 340px">
      <section class="card"><div class="hd"><h2>Claims analytics</h2><span class="sub">Weekly, last 12 weeks</span></div><div id="c-weekly-legend"></div><div class="chart" id="c-weekly"></div></section>
      <section class="card"><div class="hd"><h2>Claimed amount by line</h2><span class="sub">AED, last 12 weeks</span></div><div class="chart" id="c-byline"></div></section>
      <section class="card"><div class="hd"><h2>Alert analytics</h2><span class="spacer"></span><a href="#/inbox" class="small">Inbox →</a></div><div id="c-alertgauge"></div><div class="list" id="c-alerts"></div></section>
    </div>
    <section class="card"><div class="hd"><h2>Claims agents · live runs</h2><span class="sub">Every claim goes through intake → fraud scoring → coverage → decision</span><span class="spacer"></span><a href="#/agents" class="small">All runs →</a></div><div class="list" id="c-runs"></div></section>`;
    const f = S.claimsFilter;
    $$("#c-status button").forEach((b) => { b.classList.toggle("on", b.dataset.v === f.status); b.onclick = () => { f.status = b.dataset.v; $$("#c-status button").forEach((x) => x.classList.toggle("on", x === b)); load(); }; });
    $("#c-line").value = f.line;
    $("#c-line").onchange = (e) => { f.line = e.target.value; load(); };
    $("#c-new").onclick = newClaimModal;
  },
  async load() {
    const d = await api.get("/view/claims");
    if (S.view !== "claims") return;
    const a = d.analytics, f = S.claimsFilter;
    const kpi = (icon, label, val, delta) => `<div class="card kpi"><div class="top-row"><div class="ic">${ic(icon)}</div><span class="eyebrow">${label}</span></div><div class="val num">${val}</div><div class="delta">${delta}</div></div>`;
    $("#c-kpis").innerHTML = [
      kpi("claims", "Open claims", n0(a.open), `${aed(a.openAmount)} exposure`),
      kpi("target", "Avg AI risk", a.avgRisk, `across ${n0(a.total)} scored claims`),
      kpi("shield", "High-risk", n0(a.highRisk), `<b class="down">${pct(a.highRiskPct)}</b> of scored claims`),
      kpi("money", "Fraud prevented", `AED ${compact(a.savedAmount)}`, `${a.confirmedFraud} confirmed · ${pct(a.precisionPct, 0)} precision`),
      kpi("bolt", "Straight-through", pct(a.straightThroughPct), "decided by agents, no touch"),
      kpi("clock", "SLA breaches", n0(a.slaBreaches), a.slaBreaches ? '<b class="down">needs attention</b>' : '<b class="up">all within SLA</b>'),
    ].join("");
    let rows = d.claims;
    if (f.status === "open") rows = rows.filter((c) => ["New", "Triage", "Investigating", "Pending approval"].includes(c.status));
    else if (f.status) rows = rows.filter((c) => c.status === f.status);
    if (f.line) rows = rows.filter((c) => c.line === f.line);
    if (f.q) { const k = f.q.toLowerCase(); rows = rows.filter((c) => [c.id, c.claimant, c.incident, c.adjuster].some((v) => v?.toLowerCase().includes(k))); }
    $("#c-count").textContent = `${rows.length} claims${f.q ? ` matching “${f.q}”` : ""}`;
    const fresh = new Set(rows.filter((c) => S.knownClaims.size && !S.knownClaims.has(c.id)).map((c) => c.id));
    d.claims.forEach((c) => S.knownClaims.add(c.id));
    const scroll = $("#c-table").scrollTop;
    $("#c-table").innerHTML = rows.length ? `<table class="t"><thead><tr><th>Claim</th><th>Claimant</th><th>Line</th><th class="r">Amount</th><th>Status</th><th>AI risk</th><th class="hide-sm">Adjuster</th><th class="hide-sm">SLA</th><th class="hide-sm">Submitted</th></tr></thead><tbody>${rows.slice(0, 150).map((c) => `
      <tr class="click ${fresh.has(c.id) ? "fresh" : ""}" data-claim="${c.id}"><td class="mono">${c.id}</td>
      <td><div class="who">${avatar(c.claimant)}<div style="min-width:0"><div class="nm">${h(c.claimant)}</div><div class="ds">${h(c.incident)}</div></div></div></td>
      <td>${h(c.line)}</td><td class="r num">${n0(c.amount)}</td><td>${pill(c.status)}</td>
      <td><div class="row">${riskBadge(c.risk, c.band)}${c.signals ? `<span class="small muted">${c.signals} signal${c.signals > 1 ? "s" : ""}</span>` : ""}</div></td>
      <td class="hide-sm">${h(c.adjuster || "—")}</td>
      <td class="hide-sm num">${c.sla == null ? '<span class="faint">—</span>' : c.sla < 0 ? `<span style="color:#ff7a7b;font-weight:650">${-c.sla}d over</span>` : `${c.sla}d left`}</td>
      <td class="hide-sm muted">${ago(c.submittedAt)}</td></tr>`).join("")}</tbody></table>` : '<div class="empty">No claims match these filters.</div>';
    $("#c-table").scrollTop = scroll;
    $$("#c-table [data-claim]").forEach((r) => (r.onclick = () => openClaim(r.dataset.claim)));

    const openRisk = d.claims.filter((c) => c.risk != null && ["New", "Triage", "Investigating", "Pending approval"].includes(c.status));
    const avgOpen = openRisk.length ? Math.round(openRisk.reduce((s, c) => s + c.risk, 0) / openRisk.length) : 0;
    gauge($("#c-gauge"), { value: avgOpen, label: "avg open-claim risk", size: 150, color: avgOpen >= 70 ? "var(--critical)" : avgOpen >= 40 ? "var(--warning)" : "var(--accent-2)" });
    const stat = (v, l) => `<div style="padding:5px 0"><div style="font-size:20px;font-weight:750;color:#7cc0ff" class="num">${v}</div><div class="small muted">${l}</div></div>`;
    $("#c-fraud-stats").innerHTML = stat(pct(a.highRiskPct), "flagged high-risk") + stat(pct(a.precisionPct, 0), "confirmed on review") + stat(openRisk.filter((c) => c.risk >= 70).length, "open high-risk now");
    hbars($("#c-signals"), { items: a.signalCounts.slice(0, 6).map((s) => ({ label: s.label, value: s.count })), color: "var(--s1)", stacked: true });

    lineChart($("#c-weekly"), { series: [{ name: "Received", values: a.weekly.map((w) => w.received), color: "var(--s1)" }, { name: "Flagged high-risk", values: a.weekly.map((w) => w.flagged), color: "var(--s2)" }], labels: a.weekly.map((w) => day(w.week)), area: true, height: 210 });
    $("#c-weekly-legend").innerHTML = legend([{ label: "Received", color: "var(--s1)" }, { label: "Flagged high-risk", color: "var(--s2)" }]);
    barChart($("#c-byline"), { labels: a.byLine.map((x) => x.line), values: a.byLine.map((x) => x.amount), yFormat: (v) => compact(v), name: "Claimed amount (AED)", height: 230, xEvery: 1 });

    const openAlerts = d.alerts.filter((x) => x.status === "open").length;
    gauge($("#c-alertgauge"), { value: d.alerts.length ? Math.round((100 * (d.alerts.length - openAlerts)) / d.alerts.length) : 100, text: `${d.alerts.length ? Math.round((100 * (d.alerts.length - openAlerts)) / d.alerts.length) : 100}%`, label: "alerts handled", size: 130 });
    $("#c-alerts").innerHTML = d.alerts.length ? d.alerts.slice(0, 4).map((x) => `<div class="li click" data-ref="${h(x.ref || "")}"><div class="grow"><div class="t1">${h(x.title)}</div><div class="t2">${h(x.detail || "")}</div></div>${sevPill(x.severity)}</div>`).join("") : '<div class="empty small">No claim alerts yet — high-risk claims raise one automatically.</div>';
    $("#c-runs").innerHTML = d.runs.length ? d.runs.map(runLi).join("") : '<div class="empty small">Runs appear here as claims arrive. Submit a claim to watch the agents work.</div>';
    $$("#c-runs [data-run]").forEach((r) => (r.onclick = () => openRun(r.dataset.run)));
  },
};
const runLi = (r) => `<div class="li click" data-run="${r.id}"><div class="ic">${ic(r.domain === "claims" ? "claims" : r.domain === "funds" ? "funds" : r.domain === "governance" ? "shield" : "orbit")}</div><div class="grow"><div class="t1">${h(r.name)}${r.input?.claimId ? ` · <span class="mono">${h(r.input.claimId)}</span>` : ""}</div><div class="t2">${h(r.result?.outcome || r.result?.recommendation || r.error || (r.status === "running" ? `${r.stage} stage…` : r.status === "waiting_approval" ? "Waiting for a human decision" : ""))} · ${ago(r.startedAt)} · ${h(r.trigger?.name || r.trigger?.by || r.trigger?.type || "")}</div></div>${pill(r.status)}</div>`;

function newClaimModal() {
  const m = modal("Submit a claim (first notice of loss)", `
    <form class="form" id="fnol">
      <label class="field full">Claimant<input type="text" name="claimant" required value="Layla Haddad"/></label>
      <label class="field">Line of business<select name="line">${["Motor", "Property", "Health", "Travel", "Life", "Marine"].map((l) => `<option>${l}</option>`).join("")}</select></label>
      <label class="field">Amount (AED)<input type="number" name="amount" min="1" required value="18500"/></label>
      <label class="field full">What happened<input type="text" name="incident" required value="Rear-end collision at a traffic light"/></label>
      <label class="field">Incident date<input type="date" name="incidentDate" value="${new Date().toISOString().slice(0, 10)}"/></label>
      <label class="field">Policy start<input type="date" name="policyStart" value="${new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 10)}"/></label>
      <label class="field">Provider / repair shop<input type="text" name="provider" placeholder="e.g. Speedline Auto Body (watchlist)"/></label>
      <label class="field">Channel<select name="channel">${["Mobile app", "Web portal", "Broker", "Call centre"].map((l) => `<option>${l}</option>`).join("")}</select></label>
      <p class="full small muted" style="margin:0">Tip: an amount above AED 50,000 goes to human approval; a policy that started days before the incident, or a watch-listed provider, raises the fraud score.</p>
      <div class="full row"><span class="spacer"></span><button type="button" class="btn ghost" data-cancel>Cancel</button><button class="btn primary">${ic("play")}Submit & triage</button></div>
    </form>`);
  m.querySelector("#fnol").onsubmit = async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target));
    fd.amount = Number(fd.amount);
    try {
      const c = await api.tool("claim_create", fd);
      m.remove();
      toast(`<b>${h(c.id)} submitted.</b> The intake & triage workflow has started.`, "good", c.id);
      setTimeout(() => openClaim(c.id), 300);
    } catch (err) { fail(err); }
  };
}

async function openClaim(cid) {
  let d;
  try { d = await api.get(`/claims/${encodeURIComponent(cid)}`); } catch (e) { return fail(e); }
  const c = d.claim;
  const cov = await api.tool("claim_check_coverage", { id: c.id }).catch(() => null);
  const open = ["New", "Triage", "Investigating", "Pending approval"].includes(c.status);
  const pending = d.approvals.filter((a) => a.status === "pending");
  const body = `
    <div class="row wrap">${pill(c.status)}${riskBadge(c.risk?.score, c.risk?.band)}<span class="muted small">${c.risk ? `${c.risk.band} fraud risk` : "Not scored yet"}</span><span class="spacer"></span>
      <button class="btn sm" data-act="triage">${ic("play")}Run triage</button><button class="btn sm" data-act="investigate">${ic("shield")}Investigate</button></div>
    ${pending.map((a) => `<div class="card" style="border-color:rgba(251,179,21,.5)"><div class="row wrap"><b>${h(a.title)}</b><span class="spacer"></span><button class="btn sm good" data-apr="${a.id}" data-d="approve">${ic("check")}Approve</button><button class="btn sm bad" data-apr="${a.id}" data-d="reject">${ic("x")}Reject</button></div><div class="small muted" style="margin-top:6px">${h(a.detail)}</div></div>`).join("")}
    <div class="grid g2 stack-md">
      <div class="card"><div class="eyebrow" style="margin-bottom:8px">Fraud signals</div>${c.risk?.signals.length ? `<div class="list">${c.risk.signals.map((s) => `<div class="li"><div class="grow"><div class="t1" style="white-space:normal">${h(s.label)}</div></div><b class="num">+${s.weight}</b></div>`).join("")}</div>` : `<div class="muted small">${c.risk ? "No fraud indicators fired." : "The fraud agent scores this claim during triage."}</div>`}</div>
      <div class="card"><div class="eyebrow" style="margin-bottom:8px">Coverage</div>${cov ? `<div class="row">${cov.covered && cov.withinLimit ? pill("Approved", "Covered") : cov.covered ? pill("Pending approval", "Partly covered") : pill("Rejected", "Not covered")}</div><dl class="kv" style="margin-top:10px"><dt>Line limit</dt><dd class="num">${aed(cov.limit)}</dd><dt>Payable</dt><dd class="num">${aed(cov.payable)}</dd></dl>${cov.reasons.map((r) => `<div class="small" style="color:var(--warning);margin-top:6px">${h(r)}</div>`).join("")}` : ""}</div>
    </div>
    <div class="card"><dl class="kv">
      <dt>Claimant</dt><dd>${h(c.claimant)}</dd><dt>Policy</dt><dd class="mono">${h(c.policyNo)} · since ${h(c.policyStart)}</dd>
      <dt>Incident</dt><dd>${h(c.incident)} · ${h(c.incidentDate)}</dd><dt>Amount</dt><dd class="num">${aed(c.amount)}</dd>
      <dt>Line / channel</dt><dd>${h(c.line)} · ${h(c.channel)} · ${h(c.region)}</dd><dt>Provider</dt><dd>${h(c.provider || "—")}</dd>
      <dt>Payout account</dt><dd class="mono">${h(c.payoutAccount || "—")}</dd><dt>Adjuster</dt><dd>${h(c.adjuster || "Unassigned")}</dd>
      <dt>SLA</dt><dd>${c.slaDaysLeft == null ? "Closed" : c.slaDaysLeft < 0 ? `<span style="color:#ff7a7b">${-c.slaDaysLeft} days over</span>` : `${c.slaDaysLeft} days left`}</dd>
    </dl></div>
    <div class="row wrap"><span class="eyebrow">Decide</span><span class="spacer"></span>
      <button class="btn sm good" data-set="Approved" ${open ? "" : "disabled"}>Approve</button><button class="btn sm bad" data-set="Rejected" ${open ? "" : "disabled"}>Reject</button>
      <button class="btn sm" data-set="Paid" ${c.status === "Approved" ? "" : "disabled"}>Mark paid</button><button class="btn sm" data-act="assign">Auto-assign</button></div>
    <div class="card"><div class="eyebrow" style="margin-bottom:10px">History</div><div class="timeline">${[...c.history].reverse().map((e) => `<div class="ev"><b>${h(e.status)}</b> <span class="muted">· ${h(e.by)} · ${ago(e.ts)}</span>${e.note ? `<div class="small muted">${h(e.note)}</div>` : ""}</div>`).join("")}</div></div>
    ${d.runs.length ? `<div class="card"><div class="eyebrow" style="margin-bottom:6px">Agent runs</div><div class="list">${d.runs.map(runLi).join("")}</div></div>` : ""}
    ${d.docs.length ? `<div class="card"><div class="eyebrow" style="margin-bottom:6px">Documents</div><div class="list">${d.docs.map(docLi).join("")}</div></div>` : ""}
    <div class="card"><div class="eyebrow" style="margin-bottom:6px">Link analysis</div>
      <div class="small muted">Same claimant: ${d.related.sameClaimant.length} · Shared payout account: ${d.related.sharedPayoutAccount.length} · Same provider: ${d.related.sameProvider.length}</div>
      <div class="list">${[...d.related.sharedPayoutAccount.map((x) => ({ ...x, why: "shared account" })), ...d.related.sameClaimant.map((x) => ({ ...x, why: "same claimant" }))].slice(0, 8).map((x) => `<div class="li click" data-ref="${x.id}"><span class="mono">${x.id}</span><div class="grow"><div class="t2">${h(x.claimant)} · ${h(x.why)} · ${aed(x.amount)}</div></div>${pill(x.status)}</div>`).join("")}</div></div>`;
  const w = drawer(`<span class="mono">${h(c.id)}</span> · ${h(c.claimant)}`, body);
  S.drawer = { claimId: c.id, reload: () => openClaim(c.id).then(() => {}) };
  w.querySelector('[data-act="triage"]').onclick = () => runWorkflow("claim_intake_triage", { claimId: c.id });
  w.querySelector('[data-act="investigate"]').onclick = () => runWorkflow("fraud_investigation", { claimId: c.id });
  w.querySelector('[data-act="assign"]').onclick = async () => { await api.tool("claim_assign", { id: c.id }).catch(fail); openClaim(c.id); };
  $$("[data-set]", w).forEach((b) => (b.onclick = async () => { const note = b.dataset.set === "Paid" ? "Payment released" : prompt(`Note for ${b.dataset.set.toLowerCase()} (optional)`) ?? null; if (note === null) return; await api.tool("claim_update_status", { id: c.id, status: b.dataset.set, note: note || undefined }).catch(fail); openClaim(c.id); }));
  $$("[data-apr]", w).forEach((b) => (b.onclick = () => decide(b.dataset.apr, b.dataset.d).then(() => setTimeout(() => openClaim(c.id), 900))));
  $$("[data-run]", w).forEach((r) => (r.onclick = () => openRun(r.dataset.run)));
  $$("[data-doc]", w).forEach((r) => (r.onclick = () => openDoc(r.dataset.doc)));
}

async function decide(id, decision) {
  const comment = decision === "reject" ? prompt("Reason for rejecting (optional)") : "";
  if (comment === null) return;
  try { await api.tool("approval_decide", { id, decision, comment: comment || undefined, decidedBy: "Operator" }); toast(`<b>${decision === "approve" ? "Approved" : "Rejected"}.</b> The workflow resumes now.`, "good"); scheduleRefresh(); }
  catch (e) { fail(e); }
}
const docLi = (d) => `<div class="li click" data-doc="${d.id}"><div class="ic">${ic(d.kind === "xlsx" ? "chart" : "doc")}</div><div class="grow"><div class="t1">${h(d.name)}</div><div class="t2">${h(d.kind?.toUpperCase())} · ${Math.max(1, Math.round(d.size / 1024))} KB · ${h(d.by)} · ${ago(d.ts)}</div></div></div>`;

async function openDoc(did) {
  try {
    const d = await api.get(`/documents/${did}`);
    drawer(h(d.name), `<div class="row wrap"><span class="chip">${h(d.kind?.toUpperCase())}</span><span class="muted small">${h(d.by)} · ${new Date(d.ts).toLocaleString("en-GB")}</span>${d.runId ? `<a href="#" data-ref="${h(d.runId)}" class="small">${h(d.runId)}</a>` : ""}</div>${d.summary ? `<p class="muted">${h(d.summary)}</p>` : ""}<div class="doc">${d.content ? md(d.content) : '<span class="muted">Seeded sample document — no content stored.</span>'}</div>`);
  } catch (e) { fail(e); }
}

// ---------------- RUN DETAIL ----------------
async function openRun(runId) {
  let d;
  try { d = await api.get(`/runs/${runId}`); } catch (e) { return fail(e); }
  const r = d.run;
  const STAGES = ["Intake", "Plan", "Execute", "Validate", "Deliver"];
  const pendingApr = r.waitingOn;
  const scroller = S.drawer?.runId === runId ? $("#drawer .db")?.scrollTop : 0;
  const body = `
    <div class="row wrap">${pill(r.status)}<span class="muted small">Started ${ago(r.startedAt)} · ${dur(r.startedAt, r.finishedAt)} · trigger: ${h(r.trigger?.name || r.trigger?.by || r.trigger?.type)}</span></div>
    <div class="card glow">${stepper(r)}</div>
    ${pendingApr ? `<div class="card" style="border-color:rgba(251,179,21,.6)"><div class="row wrap"><b>Waiting for your decision</b><span class="spacer"></span><button class="btn sm good" data-apr="${pendingApr}" data-d="approve">${ic("check")}Approve</button><button class="btn sm bad" data-apr="${pendingApr}" data-d="reject">${ic("x")}Reject</button></div></div>` : ""}
    <div class="card"><div class="eyebrow" style="margin-bottom:10px">Steps · ${r.steps.length}</div><div class="timeline">${r.steps.map((s) => `<div class="ev ${s.status === "failed" || s.status === "denied" ? "fail" : s.status === "waiting" ? "wait" : ""}"><div class="row wrap"><span class="chip">${h(s.stage)}</span><b>${h(s.agentName)}</b><span class="mono">${h(s.tool)}</span>${pill(s.status)}${s.ms != null ? `<span class="faint small">${s.ms} ms</span>` : ""}</div>${s.summary || s.error ? `<div class="small ${s.error ? "" : "muted"}" style="${s.error ? "color:#ff7a7b" : ""}">${h(s.error || s.summary)}</div>` : ""}</div>`).join("") || '<div class="muted small">Starting…</div>'}</div></div>
    ${r.log.filter((l) => l.kind !== "stage").length ? `<div class="card"><div class="eyebrow" style="margin-bottom:6px">Agent notes</div>${r.log.filter((l) => l.kind !== "stage").map((l) => `<div class="small" style="padding:4px 0;${l.kind === "error" ? "color:#ff7a7b" : l.kind === "alert" ? "color:var(--serious)" : ""}">${time(l.ts)} · ${h(l.text)}</div>`).join("")}</div>` : ""}
    ${r.result ? `<div class="card"><div class="eyebrow" style="margin-bottom:8px">Result</div><dl class="kv">${Object.entries(r.result).map(([k, v]) => `<dt>${h(k)}</dt><dd>${k === "documentId" ? `<a href="#" data-ref="${h(v)}">${h(v)} · open</a>` : k === "claimId" ? `<a href="#" data-ref="${h(v)}">${h(v)}</a>` : h(Array.isArray(v) ? v.join("; ") || "none" : v)}</dd>`).join("")}</dl></div>` : ""}
    <div class="card"><div class="eyebrow" style="margin-bottom:6px">Audit trail · ${d.audit.length} entries</div><div class="table-wrap" style="max-height:300px"><table class="t"><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Result</th></tr></thead><tbody>${[...d.audit].reverse().map((a) => `<tr><td class="mono">${time(a.ts)}</td><td>${h(a.actor)}</td><td>${h(a.action)}${a.tool ? ` <span class="faint mono">${h(a.tool)}</span>` : ""}</td><td>${auditResult(a.result)}</td></tr>`).join("")}</tbody></table></div></div>`;
  const w = drawer(`${h(r.name)} <span class="mono faint">${h(r.id)}</span>`, body, { actions: r.status !== "running" && r.status !== "waiting_approval" ? `<button class="btn sm" id="rerun">${ic("refresh")}Re-run</button>` : "" });
  if (scroller) w.querySelector(".db").scrollTop = scroller;
  S.drawer = { runId: r.id, reload: ["running", "waiting_approval"].includes(r.status) ? () => openRun(r.id) : null };
  $("#rerun", w)?.addEventListener("click", () => runWorkflow(r.workflowId, r.input));
  $$("[data-apr]", w).forEach((b) => (b.onclick = () => decide(b.dataset.apr, b.dataset.d)));
}
function stepper(r) {
  const STAGES = [["Intake", "Request received"], ["Plan", "Analyze & decompose"], ["Execute", "Tools & actions"], ["Validate", "Check & verify"], ["Deliver", "Results & record"]];
  const done = r.status === "completed";
  return `<div class="stepper">${STAGES.map(([s, sub], i) => { const st = done || r.stagesDone?.includes(s) ? "done" : r.stage === s && ["running", "waiting_approval"].includes(r.status) ? "now" : r.stage === s && r.status === "failed" ? "now" : ""; return `<div class="step ${st}"><div class="n">${st === "done" ? ic("check", 'style="width:18px;height:18px"') : i + 1}</div><b>${s}</b><small>${sub}</small></div>`; }).join("")}</div>`;
}
const miniResult = (r) => `<span class="mini ${["PASS", "SUCCESS", "STORED", "APPROVED"].includes(r) ? "good" : ["DENIED", "FAILED", "REJECTED"].includes(r) ? "critical" : ["ALLOWED", "PENDING"].includes(r) ? "warning" : "info"}">${h(r)}</span>`;
const auditResult = (r) => `<span class="pill ${["PASS", "SUCCESS", "STORED", "APPROVED", "ALLOWED"].includes(r) ? (r === "ALLOWED" ? "warning" : "good") : ["DENIED", "FAILED", "REJECTED"].includes(r) ? "critical" : r === "PENDING" ? "warning" : "info"}">${h(r)}</span>`;

// ---------------- GOVERNANCE ----------------
const CAT_ICON = { "Policy & Guardrails": ["shield", "Prevent. Detect. Remediate."], "Identity & Access": ["user", "Zero Trust. Least Privilege."], "Audit & Compliance": ["audit", "Continuous audit. Evidence."], "Monitoring & Alerts": ["bell", "Real-time. Proactive."], "Data Protection": ["lock", "Classify. Encrypt. Retain."], "Network Security": ["globe", "Segment. Filter. Inspect."] };
VIEWS.governance = {
  mount(el) {
    el.innerHTML = `
    <div class="row wrap"><span class="muted">Secure. Compliant. Observable. Automated.</span><span class="spacer"></span><button class="btn" id="g-access">${ic("user")}Run access review</button><button class="btn primary" id="g-scan">${ic("play")}Run policy scan</button></div>
    <div class="plane">
      <div class="grid" id="g-domains" style="align-content:start;gap:10px"></div>
      <div class="grid" style="align-content:start">
        <section class="card glow"><div class="hd"><span class="eyebrow">Multi-stage workflow</span><span class="spacer"></span><span id="g-live-meta" class="small muted"></span></div><div id="g-stepper"></div></section>
        <div class="grid stack-md" style="grid-template-columns:minmax(0,1fr) 140px minmax(0,1.15fr)">
          <section class="card"><div class="hd"><span class="eyebrow">Tool calls</span></div><div class="list" id="g-tools"></div></section>
          <div class="hub" id="g-hub"></div>
          <section class="card"><div class="hd"><span class="eyebrow">Audit logs</span></div><div class="list" id="g-audit"></div><button class="btn sm ghost" id="g-audit-all" style="margin-top:8px;width:100%;justify-content:center">View full audit trail →</button></section>
        </div>
      </div>
      <div class="right grid" style="align-content:start">
        <section class="card"><div class="hd"><span class="eyebrow">Data & documents</span></div><div class="list" id="g-docs"></div></section>
        <section class="card glow"><div class="hd"><span class="eyebrow">Data protection posture</span></div><div class="list shield-list" id="g-shield"></div></section>
      </div>
    </div>
    <section class="card"><div class="hd" style="justify-content:center"><span class="eyebrow">Agent fleet</span></div><div class="fleet" id="g-fleet"></div>
      <div class="eyebrow" style="text-align:center;margin:12px 0 8px">Governance rails (policies & controls)</div><div class="rails" id="g-rails"></div></section>
    <div class="statusbar" id="g-status"></div>
    <div class="grid g2">
      <section class="card"><div class="hd"><h2>Open findings</h2><span class="sub" id="g-find-sub"></span><span class="spacer"></span><button class="btn sm ghost hidden" id="g-clear-cat">Clear filter</button></div><div class="table-wrap" style="max-height:360px" id="g-findings"></div></section>
      <section class="card"><div class="hd"><h2>Guardrail policies</h2></div><div class="table-wrap" style="max-height:360px" id="g-policies"></div></section>
    </div>
    <div class="grid g2">
      <section class="card"><div class="hd"><h2>Privileged identities</h2><span class="sub">Zero Trust · least privilege</span></div><div class="table-wrap" id="g-identities"></div></section>
      <section class="card"><div class="hd"><h2>Open alerts</h2><span class="spacer"></span><a href="#/inbox" class="small">Inbox →</a></div><div class="list" id="g-alerts"></div></section>
    </div>`;
    $("#g-scan").onclick = () => runWorkflow("governance_policy_scan");
    $("#g-access").onclick = () => runWorkflow("access_review");
    $("#g-audit-all").onclick = openAudit;
    $("#g-clear-cat").onclick = () => { S.govCat = null; load(); };
  },
  async load() {
    const d = await api.get("/view/governance");
    if (S.view !== "governance") return;
    const st = d.status;
    $("#g-domains").innerHTML = st.byCategory.map((c) => `<div class="domain-card ${S.govCat === c.category ? "on" : ""}" data-cat="${h(c.category)}"><div class="ic">${ic(CAT_ICON[c.category]?.[0] || "shield")}</div><div style="min-width:0;flex:1"><b>${h(c.category)}</b><small>${h(CAT_ICON[c.category]?.[1] || "")}</small></div><span class="pill ${c.pct >= 99 ? "good" : c.pct >= 90 ? "warning" : "critical"}">${c.pct}%</span></div>`).join("");
    $$("#g-domains [data-cat]").forEach((x) => (x.onclick = () => { S.govCat = S.govCat === x.dataset.cat ? null : x.dataset.cat; load(); }));
    const r = d.live;
    $("#g-stepper").innerHTML = r ? stepper(r) : stepper({ stagesDone: [], status: "idle" });
    $("#g-live-meta").innerHTML = r ? `<a href="#" data-ref="${r.id}">${h(r.name)}</a> · ${pill(r.status)} · ${ago(r.startedAt)}` : "No runs yet";
    const steps = r ? [...r.steps].filter((s) => s.tool !== "approval").slice(-5).reverse() : [];
    $("#g-tools").innerHTML = steps.length ? steps.map((s) => `<div class="li"><div class="ic">${ic(s.tool.startsWith("claude") ? "spark" : /fund/.test(s.tool) ? "chart" : /claim/.test(s.tool) ? "claims" : /audit|document/.test(s.tool) ? "doc" : "database")}</div><div class="grow"><div class="t1 mono">${h(s.tool)}</div><div class="t2">${h(s.agentName)}</div></div><span class="mini ${STATUS_TONE[s.status] || "info"}">${h(s.status.toUpperCase())}</span></div>`).join("") : '<div class="empty small">Run a workflow to see tool calls.</div>';
    const busy = d.agents.find((a) => a.status === "working");
    $("#g-hub").innerHTML = `<div class="core">${ic("orbit")}</div><h3>ORCHESTRATOR</h3><div class="small muted">${S.boot?.ai ? h(S.boot.model) : "rules engine"}</div><div style="margin-top:8px">${busy ? `<span class="pill info">${h(busy.name)} working</span>` : '<span class="pill good">Active</span>'}</div>`;
    $("#g-audit").innerHTML = d.audit.slice(0, 7).map((a) => `<div class="li"><span class="mono faint">${time(a.ts)}</span><div class="grow"><div class="t1">${h(a.action)}</div><div class="t2">${h(a.actor)}</div></div>${miniResult(a.result)}</div>`).join("") || '<div class="empty small">No activity yet.</div>';
    $("#g-docs").innerHTML = d.documents.slice(0, 5).map(docLi).join("");
    $$("#g-docs [data-doc]").forEach((x) => (x.onclick = () => openDoc(x.dataset.doc)));
    const pol = Object.fromEntries(d.policies.map((p) => [p.id, p]));
    const okp = (...ids) => ids.every((i) => !pol[i] || pol[i].pct >= 100);
    const staleIds = d.identities.filter((i) => i.active && i.lastSignInDays >= 90 && /Owner|Contributor|Administrator/.test(i.role)).length;
    const checks = [["Encrypted", "In transit & at rest", okp("pol-encrypt-rest", "pol-tls12")], ["Classified", "Every resource tagged", okp("pol-tags")], ["Access control", staleIds ? `${staleIds} stale privileged identities` : "RBAC + least privilege", okp("pol-mfa") && !staleIds], ["Data loss prevention", "No public data endpoints", okp("pol-no-public", "pol-private-endpoint")], ["Data residency", "UAE regions only", okp("pol-region")], ["Retention policy", "Backups · 7 years", okp("pol-backup")]];
    $("#g-shield").innerHTML = checks.map(([t, s, ok]) => `<div class="li"><span class="check ${ok ? "ok" : "no"}">${ic(ok ? "check" : "x")}</span><div class="grow"><div class="t1">${t}</div><div class="t2">${h(s)}</div></div>${ok ? "" : '<span class="pill critical">Gap</span>'}</div>`).join("");
    $("#g-fleet").innerHTML = d.agents.map((a) => `<div class="agent-node ${a.status}" title="${h(a.role)}"><div class="hex">${ic(a.icon)}</div><b>${h(a.name.replace(" Agent", ""))}</b>${pill(a.status === "working" ? "running" : "completed", a.status === "working" ? "WORKING" : "ACTIVE")}</div>`).join("");
    $("#g-rails").innerHTML = [["user", "Identity", "Zero Trust"], ["shield", "Policies", "Guardrails"], ["globe", "Network", "Secure"], ["database", "Data", "Protected"], ["bell", "Monitoring", "Observable"], ["audit", "Compliance", "Auditable"]].map(([i, t, s]) => `<div class="rail">${ic(i)}<div><b>${t.toUpperCase()}</b><span class="muted">${s}</span></div></div>`).join("");
    const healthy = st.policyCompliancePct >= 95 && !d.alerts.some((a) => a.severity === "critical");
    $("#g-status").innerHTML = `
      <div><span class="check ${healthy ? "ok" : "no"}" style="width:30px;height:30px">${ic(healthy ? "check" : "x")}</span><div><small>Status</small><b style="color:${healthy ? "#4ade80" : "#ff7a7b"}">${healthy ? "Healthy" : "Attention"}</b></div></div>
      <div><div><small>Policy compliance</small><b class="num">${st.policyCompliancePct}%</b></div></div>
      <div><div><small>Secure score</small><b class="num">${st.secureScore}%</b></div></div>
      <div><div><small>Active agents</small><b class="num">${d.agents.length}</b></div></div>
      <div><div><small>Open alerts</small><b class="num">${st.openAlerts}</b></div></div>`;
    const finds = st.findings.filter((f) => !S.govCat || d.policies.find((p) => p.id === f.policyId)?.category === S.govCat);
    $("#g-find-sub").textContent = `${finds.length} on ${new Set(finds.map((f) => f.resourceId)).size} resources${S.govCat ? ` · ${S.govCat}` : ""}`;
    $("#g-clear-cat").classList.toggle("hidden", !S.govCat);
    $("#g-findings").innerHTML = finds.length ? `<table class="t"><thead><tr><th>Resource</th><th>Policy</th><th>Severity</th><th>Env</th><th></th></tr></thead><tbody>${finds.map((f) => `<tr><td><div class="nm" style="font-weight:600">${h(f.resource)}</div><div class="small muted">${h(f.type)}</div></td><td>${h(f.policy)}</td><td>${pill(f.severity === "High" ? "failed" : f.severity === "Medium" ? "pending" : "interrupted", f.severity)}</td><td>${h(f.env)}</td><td class="r">${f.policyId === "pol-region" ? '<span class="small muted">redeploy</span>' : `<button class="btn sm" data-fix="${f.resourceId}" data-pol="${f.policyId}">Remediate</button>`}</td></tr>`).join("")}</tbody></table>` : `<div class="empty">${ic("check", 'style="width:28px;height:28px;color:#4ade80"')}<div>No open findings${S.govCat ? " in this category" : ""}.</div></div>`;
    $$("#g-findings [data-fix]").forEach((b) => (b.onclick = async () => { b.disabled = true; try { await api.tool("resource_remediate", { resourceId: b.dataset.fix, policyId: b.dataset.pol }); toast("<b>Remediated.</b> Evidence written to the audit trail.", "good"); load(); } catch (e) { fail(e); } }));
    $("#g-policies").innerHTML = `<table class="t"><thead><tr><th>Policy</th><th>Effect</th><th class="r">Compliance</th><th>On</th></tr></thead><tbody>${d.policies.map((p) => `<tr><td><div style="font-weight:600">${h(p.name)}</div><div class="small muted">${h(p.category)} · ${p.checks} checks</div></td><td><span class="chip">${h(p.effect)}</span></td><td class="r num">${p.enabled ? `${p.pct}%` : "—"}</td><td><label class="toggle"><input type="checkbox" data-pol="${p.id}" ${p.enabled ? "checked" : ""} aria-label="Enable ${h(p.name)}"/><span></span></label></td></tr>`).join("")}</tbody></table>`;
    $$("#g-policies [data-pol]").forEach((x) => (x.onchange = () => api.tool("policy_toggle", { id: x.dataset.pol, enabled: x.checked }).then(load).catch(fail)));
    $("#g-identities").innerHTML = `<table class="t"><thead><tr><th>Identity</th><th>Role</th><th class="r">Last sign-in</th><th></th></tr></thead><tbody>${d.identities.map((i) => `<tr><td><div style="font-weight:600">${h(i.name)}</div><div class="small muted">${h(i.kind)}</div></td><td>${h(i.role)}</td><td class="r num">${i.lastSignInDays}d ${i.lastSignInDays >= 90 && i.active ? '<span class="pill warning">stale</span>' : ""}</td><td class="r">${i.active ? `<button class="btn sm bad" data-rev="${i.id}">Revoke</button>` : pill("Rejected", "revoked")}</td></tr>`).join("")}</tbody></table>`;
    $$("#g-identities [data-rev]").forEach((b) => (b.onclick = async () => { if (!confirm("Revoke this role assignment?")) return; await api.tool("identity_revoke", { id: b.dataset.rev, reason: "Manual revocation" }).catch(fail); load(); }));
    $("#g-alerts").innerHTML = d.alerts.length ? d.alerts.map(alertLi).join("") : '<div class="empty small">No open alerts.</div>';
    bindAlerts($("#g-alerts"));
  },
};
const alertLi = (a) => `<div class="li"><div class="grow"><div class="t1" ${a.ref ? `data-ref="${h(a.ref)}" style="cursor:pointer"` : ""}>${h(a.title)}</div><div class="t2">${h(a.domain)} · ${ago(a.ts)}${a.detail ? ` · ${h(a.detail)}` : ""}</div></div>${sevPill(a.severity)}${a.status === "open" ? `<button class="btn sm" data-alert="${a.id}" data-s="acknowledged">Ack</button>` : ""}${a.status !== "resolved" ? `<button class="btn sm good" data-alert="${a.id}" data-s="resolved">Resolve</button>` : pill("resolved")}</div>`;
const bindAlerts = (root) => $$("[data-alert]", root).forEach((b) => (b.onclick = () => api.tool("alert_update", { id: b.dataset.alert, status: b.dataset.s }).then(scheduleRefresh).catch(fail)));

async function openAudit() {
  const d = await api.tool("audit_log_query", { limit: 300 });
  drawer("Audit trail", `<p class="muted small">Immutable record of every agent, user and MCP action — ${n0(d.total)} entries. Newest first.</p><div class="table-wrap"><table class="t"><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Result</th><th>Run</th></tr></thead><tbody>${d.entries.map((a) => `<tr><td class="mono">${new Date(a.ts).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" })}</td><td>${h(a.actor)}</td><td>${h(a.action)}${a.detail ? `<div class="small muted">${h(a.detail)}</div>` : ""}</td><td>${auditResult(a.result)}</td><td>${a.runId ? `<a href="#" data-ref="${h(a.runId)}" class="mono">${h(a.runId)}</a>` : ""}</td></tr>`).join("")}</tbody></table></div>`);
}

// ---------------- FUNDS ----------------
VIEWS.funds = {
  mount(el) {
    el.innerHTML = `
    <div class="row wrap"><div><b id="f-name"></b><div class="small muted">Consolidated view of the portfolio and key indicators</div></div><span class="spacer"></span>
      <div class="seg" id="f-period"><button data-d="22">30 days</button><button data-d="66">90 days</button><button data-d="252">12 months</button></div>
      <button class="btn" id="f-stress">${ic("bolt")}Stress test</button><button class="btn primary" id="f-close">${ic("play")}Run daily close</button></div>
    <div class="grid g5" id="f-kpis"></div>
    <div class="grid stack-md" style="grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) minmax(0,.85fr)">
      <section class="card"><div class="hd"><div><h2>Net asset evolution</h2><div class="sub" id="f-nav-sub"></div></div></div><div class="chart" id="f-nav"></div></section>
      <section class="card"><div class="hd"><div><h2>Portfolio composition</h2><div class="sub">Allocation by asset class</div></div></div><div class="row wrap" style="gap:14px"><div id="f-donut" style="flex:0 0 190px"></div><div id="f-alloc" style="flex:1;min-width:160px"></div></div></section>
      <section class="card"><div class="hd"><div><h2>Risk indicators</h2><div class="sub" id="f-risk-sub"></div></div></div><div class="list" id="f-risk"></div></section>
    </div>
    <div class="grid stack-md" style="grid-template-columns:minmax(0,1.3fr) minmax(0,.85fr) minmax(0,1fr)">
      <section class="card"><div class="hd"><div><h2>Performance</h2><div class="sub">Cumulative return vs benchmarks</div></div></div><div id="f-perf-legend"></div><div class="row" style="align-items:stretch;gap:12px"><div class="chart" id="f-perf" style="flex:1;min-width:0"></div><div id="f-perf-side" class="hide-sm" style="width:118px;display:flex;flex-direction:column;gap:8px"></div></div></section>
      <section class="card"><div class="hd"><div><h2>By indexer</h2><div class="sub">Portfolio split</div></div></div><div id="f-idx"></div></section>
      <section class="card"><div class="hd"><div><h2>Fund flows</h2><div class="sub">Subscriptions and redemptions per day (R$)</div></div><span class="spacer"></span><div style="text-align:right"><div class="eyebrow">Net</div><b id="f-net" class="num"></b></div></div><div class="chart" id="f-flows"></div></section>
    </div>
    <div class="grid stack-md" style="grid-template-columns:minmax(0,1fr) 360px">
      <section class="card"><div class="row wrap" id="f-high" style="gap:0"></div></section>
      <section class="card" id="f-report"></section>
    </div>
    <section class="card"><div class="hd"><h2>Fund agents · recent runs</h2></div><div class="list" id="f-runs"></div></section>
    <p class="small faint">Prototype data. Figures are for demonstration only and are not investment advice.</p>`;
    $$("#f-period button").forEach((b) => { b.classList.toggle("on", +b.dataset.d === S.fundDays); b.onclick = () => { S.fundDays = +b.dataset.d; $$("#f-period button").forEach((x) => x.classList.toggle("on", x === b)); load(); }; });
    $("#f-close").onclick = () => runWorkflow("fund_daily_close");
    $("#f-stress").onclick = () => {
      const m = modal("Stress test", `<p class="muted">Book today's close with a market shock. A shock beyond the drawdown limit raises a critical alert, and the "limit breach" automation writes an executive brief.</p><form id="stress" class="row wrap"><label class="field">Market move (%)<input type="number" step="0.1" name="shock" value="-4.5"/></label><span class="spacer"></span><button type="button" class="btn ghost" data-cancel>Cancel</button><button class="btn primary">Run stress close</button></form>`);
      m.querySelector("#stress").onsubmit = (e) => { e.preventDefault(); m.remove(); runWorkflow("fund_daily_close", { shock: Number(new FormData(e.target).get("shock")) }); };
    };
  },
  async load() {
    const d = await api.get(`/view/funds?days=${S.fundDays}`);
    if (S.view !== "funds") return;
    const o = d.overview, rk = d.risk;
    $("#f-name").textContent = o.fund;
    const ser = o.series;
    const kpi = (icon, label, val, sub, spark) => `<div class="card kpi"><div class="top-row"><div class="ic">${ic(icon)}</div><span class="eyebrow">${label}</span></div><div class="row" style="justify-content:space-between;align-items:flex-end"><div style="min-width:0"><div class="val num">${val}</div><div class="delta">${sub}</div></div>${spark ? `<div style="flex:none">${spark.replace('class="spark"', '')}</div>` : ""}</div></div>`;
    const ring = `<svg class="spark" width="46" height="46" viewBox="0 0 46 46" aria-hidden="true"><circle cx="23" cy="23" r="18" fill="none" stroke="var(--grid)" stroke-width="5"/><circle cx="23" cy="23" r="18" fill="none" stroke="var(--s6)" stroke-width="5" stroke-linecap="round" stroke-dasharray="${(113.1 * o.exposurePct) / 100} 113.1" transform="rotate(-90 23 23)"/></svg>`;
    $("#f-kpis").innerHTML = [
      kpi("funds", "Net assets", brl(o.aum), `<b class="${o.aumChangePct >= 0 ? "up" : "down"}">${signed(o.aumChangePct)}</b> in period`, sparkline(ser.map((p) => p.aum), { color: "var(--s6)", w: 64 })),
      kpi("chart", "Return", signed(o.returnPct), `${o.pctOfCdi}% of CDI in period`, sparkline(ser.map((p) => p.fund), { color: "var(--s1)", w: 64 })),
      kpi("money", "Quota value", `R$ ${o.quota.toFixed(6)}`, "current quota", sparkline(ser.map((p) => p.fund), { color: "var(--s7)", w: 64 })),
      kpi("users", "Investors", n0(o.investors), `<b class="${o.investorsChange >= 0 ? "up" : "down"}">${o.investorsChange >= 0 ? "+" : ""}${o.investorsChange}</b> in period`),
      kpi("target", "Total exposure", pct(o.exposurePct, 2), "of net assets allocated", ring),
    ].join("");
    $("#f-nav-sub").textContent = `Last ${S.fundDays === 22 ? "30 days" : S.fundDays === 66 ? "90 days" : "12 months"} · as of ${o.asOf}`;
    lineChart($("#f-nav"), { series: [{ name: "Net assets", values: ser.map((p) => p.aum), color: "var(--s1)" }], labels: ser.map((p) => day(p.date)), area: true, yFormat: (v) => `R$ ${(v / 1e6).toFixed(0)}M`, tipFormat: (v) => `R$ ${(v / 1e6).toFixed(1)}M`, height: 300 });
    const allocColors = ["var(--s1)", "var(--s7)", "var(--s4)", "var(--s8)", "var(--s3)"];
    donut($("#f-donut"), { items: o.allocation.map((a, k) => ({ label: a.label, value: a.pct, color: allocColors[k] })), center: brl(o.aum), sub: "Net assets", format: (v) => `${v}%` });
    $("#f-alloc").innerHTML = o.allocation.map((a, k) => `<div class="row" style="padding:5px 0"><i style="width:10px;height:10px;border-radius:3px;background:${allocColors[k]};flex:none"></i><span class="muted" style="flex:1">${h(a.label)}</span><b class="num">${a.pct.toFixed(1)}%</b></div>`).join("");
    $("#f-risk-sub").textContent = `Metrics for the selected period`;
    const lim = rk.limits;
    const rows = [["Annualised volatility", pct(rk.volatility, 2)], ["VaR 95% (10 days)", pct(rk.var95, 2), rk.var95 > lim.var95 ? `limit ${lim.var95}%` : null], ["Sharpe ratio (vs CDI)", rk.sharpe.toFixed(2)], ["Maximum drawdown", pct(rk.maxDrawdown, 2), rk.maxDrawdown < lim.maxDrawdown ? `limit ${lim.maxDrawdown}%` : null], ["Beta (vs IMA-B)", rk.beta.toFixed(2)], ["Tracking error", pct(rk.trackingError, 2)]];
    $("#f-risk").innerHTML = rows.map(([l, v, breach]) => `<div class="li"><span class="grow muted">${l}</span>${breach ? `<span class="pill critical" title="Breach">${h(breach)}</span>` : ""}<b class="num" style="font-size:16px">${v}</b></div>`).join("") + (rk.breaches.length ? "" : `<div class="small" style="color:#4ade80;margin-top:6px">✓ All mandate limits respected</div>`);
    const perfColors = ["var(--s1)", "var(--s6)", "var(--s7)"];
    lineChart($("#f-perf"), { series: [{ name: "Fund", values: ser.map((p) => p.fund), color: perfColors[0] }, { name: "CDI", values: ser.map((p) => p.cdi), color: perfColors[1], dashed: true }, { name: "IMA-B", values: ser.map((p) => p.imab), color: perfColors[2], dashed: true }], labels: ser.map((p) => day(p.date)), yFormat: (v) => `${v.toFixed(1)}%`, tipFormat: (v) => `${v.toFixed(2)}%`, zeroLine: true, height: 230 });
    $("#f-perf-legend").innerHTML = legend([{ label: "Fund", color: perfColors[0] }, { label: "CDI", color: perfColors[1] }, { label: "IMA-B", color: perfColors[2] }]);
    $("#f-perf-side").innerHTML = [["Fund", o.returnPct, perfColors[0]], ["CDI", o.cdiPct, perfColors[1]], ["IMA-B", o.imabPct, perfColors[2]]].map(([l, v, c]) => `<div class="card" style="padding:10px"><div class="small muted"><i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${c};margin-right:6px"></i>${l}</div><b class="num" style="font-size:16px">${signed(v)}</b></div>`).join("");
    hbars($("#f-idx"), { items: o.indexers.map((x) => ({ label: x.label, value: x.pct })), format: (v) => `${v.toFixed(1)}%`, color: "var(--s1)" });
    const fl = o.flows;
    barChart($("#f-flows"), { labels: fl.map((f) => day(f.date)), values: fl.map((f) => f.net), yFormat: (v) => `${(v / 1e6).toFixed(0)}M`, name: "Net flow (R$)", height: 230, negColor: "var(--s8)" });
    $("#f-net").textContent = brl(o.netFlow);
    $("#f-net").style.color = o.netFlow >= 0 ? "#4ade80" : "#ff7a7b";
    const best = [...o.holdings].sort((a, b) => b.ret90 - a.ret90)[0];
    const contrib = [...o.holdings].sort((a, b) => b.weight * b.ret90 - a.weight * a.ret90)[1] || best;
    const bigIn = [...fl].sort((a, b) => b.inflow - a.inflow)[0];
    const hl = (label, main, sub, tone = "") => `<div style="flex:1;min-width:130px;padding:4px 16px;border-left:1px solid var(--line)"><div class="eyebrow">${label}</div><div style="font-weight:700;font-size:16px;color:${tone || "#7cc0ff"};margin-top:4px">${main}</div><div class="small muted">${sub}</div></div>`;
    $("#f-high").innerHTML = `<div style="padding:4px 16px 4px 0;flex:0 0 auto" class="row"><div class="ic" style="width:36px;height:36px;border-radius:10px;display:grid;place-items:center;background:var(--accent-soft);color:#7cc0ff">${ic("spark")}</div><b>Highlights</b></div>` + hl("Best asset", h(best.asset), `${signed(best.ret90)} · ${h(best.cls)}`) + hl("Top contribution", h(contrib.cls), `${h(contrib.asset)} · ${signed(contrib.ret90)}`) + hl("Largest subscription", brl(bigIn.inflow), day(bigIn.date)) + hl("Redemptions", brl(-o.outflow), "in the period", "#ff7a7b");
    const rep = d.reports?.[0];
    $("#f-report").innerHTML = `<div class="row" style="gap:12px"><div class="ic" style="width:44px;height:44px;border-radius:12px;display:grid;place-items:center;background:var(--accent-soft);color:#7cc0ff;flex:none">${ic("doc")}</div><div style="flex:1;min-width:0"><b>Full report</b><div class="small muted">${rep ? `${h(rep.name)} · ${ago(rep.ts)}` : "Run the daily close to publish a report."}</div></div>${rep ? `<button class="btn primary" data-doc="${rep.id}">Open report</button>` : ""}</div>`;
    $$("#f-report [data-doc]").forEach((b) => (b.onclick = () => openDoc(b.dataset.doc)));
    $("#f-runs").innerHTML = d.runs.length ? d.runs.map(runLi).join("") : '<div class="empty small">The daily close runs automatically once a day. Start one now with “Run daily close”.</div>';
    $$("#f-runs [data-run]").forEach((r) => (r.onclick = () => openRun(r.dataset.run)));
  },
};

// ---------------- AGENTS & WORKFLOWS ----------------
VIEWS.agents = {
  mount(el) {
    el.innerHTML = `
    <section class="card"><div class="hd"><h2>Agent fleet</h2><span class="sub">Each agent may only call the tools its role allows — every call is policy-checked and audited</span></div><div class="grid g3" id="a-fleet"></div></section>
    <section class="card"><div class="hd"><h2>Workflows</h2><span class="sub">Intake → Plan → Execute → Validate → Deliver</span></div><div class="grid g3" id="a-wfs"></div></section>
    <section class="card"><div class="hd"><h2>Runs</h2><span class="sub" id="a-runs-sub"></span></div><div class="table-wrap" style="max-height:520px" id="a-runs"></div></section>`;
  },
  async load() {
    const d = await api.get("/view/agents");
    if (S.view !== "agents") return;
    $("#a-fleet").innerHTML = d.agents.map((a) => `<div class="card" style="background:var(--bg-2)"><div class="row"><div class="agent-node ${a.status}" style="flex:none;padding:0"><div class="hex" style="width:42px;height:46px">${ic(a.icon)}</div></div><div style="min-width:0;flex:1"><b>${h(a.name)}</b><div class="small muted">${h(a.domain)} · ${h(a.model)}</div></div>${pill(a.status === "working" ? "running" : "completed", a.status === "working" ? "Working" : "Active")}</div><p class="small muted" style="margin:10px 0">${h(a.role)}</p><div class="row wrap small"><span class="chip">${a.tools.length} tools</span><span class="chip">${n0(a.calls)} calls</span><span class="chip">${a.successRate}% success</span>${a.denied ? `<span class="pill critical">${a.denied} denied</span>` : ""}<span class="spacer"></span><span class="faint">${a.lastActive ? ago(a.lastActive) : "idle"}</span></div></div>`).join("");
    $("#a-wfs").innerHTML = d.workflows.map((w) => `<div class="card" style="background:var(--bg-2);display:flex;flex-direction:column;gap:10px"><div class="row"><b style="flex:1">${h(w.name)}</b><span class="chip">${h(w.domain)}</span></div><div class="small muted">${h(w.description)}</div><div class="list">${w.steps.map((s) => `<div class="li" style="padding:4px 0"><span class="chip" style="min-width:68px;justify-content:center">${s.stage}</span><span class="small"><b>${h(s.agentName || "Human")}</b> · <span class="mono">${h(s.action)}</span></span></div>`).join("")}</div><div class="row"><span class="small faint">${w.runs} runs · ${w.automations.length} automation${w.automations.length === 1 ? "" : "s"}</span><span class="spacer"></span><button class="btn sm primary" data-wf="${w.id}">${ic("play")}Run</button></div></div>`).join("");
    $$("#a-wfs [data-wf]").forEach((b) => (b.onclick = () => startWorkflowModal(d.workflows.find((w) => w.id === b.dataset.wf))));
    $("#a-runs-sub").textContent = `${d.runs.length} most recent · click a run to see each agent step and its audit trail`;
    $("#a-runs").innerHTML = d.runs.length ? `<table class="t"><thead><tr><th>Run</th><th>Workflow</th><th>Status</th><th>Stage</th><th class="r">Steps</th><th>Trigger</th><th>Started</th><th class="r">Duration</th></tr></thead><tbody>${d.runs.map((r) => `<tr class="click" data-run="${r.id}"><td class="mono">${r.id}</td><td>${h(r.name)}${r.input?.claimId ? ` · <span class="mono">${h(r.input.claimId)}</span>` : ""}</td><td>${pill(r.status)}</td><td>${h(r.status === "completed" ? "Deliver" : r.stage)}</td><td class="r num">${r.steps}</td><td class="small">${h(r.trigger?.name || r.trigger?.by || r.trigger?.type)}</td><td class="muted">${ago(r.startedAt)}</td><td class="r num">${dur(r.startedAt, r.finishedAt)}</td></tr>`).join("")}</tbody></table>` : '<div class="empty">No runs yet. Start one from a workflow card.</div>';
    $$("#a-runs [data-run]").forEach((r) => (r.onclick = () => openRun(r.dataset.run)));
  },
};

async function startWorkflowModal(w) {
  const keys = Object.keys(w.input);
  if (!keys.length) return runWorkflow(w.id);
  let claimOpts = "";
  if (w.input.claimId) {
    const list = await api.tool("claims_list", { limit: 40, ...(w.id === "fraud_investigation" ? { minRisk: 40 } : {}) });
    claimOpts = list.claims.map((c) => `<option value="${c.id}">${c.id} · ${h(c.claimant)} · ${aed(c.amount)} · risk ${c.risk ?? "—"} · ${h(c.status)}</option>`).join("");
  }
  const m = modal(`Run: ${w.name}`, `<form id="wf" class="form">${keys.map((k) => k === "claimId" ? `<label class="field full">Claim<select name="claimId">${claimOpts}</select></label>` : k === "focus" ? `<label class="field full">Focus<select name="focus"><option value="all">All domains</option><option>claims</option><option>governance</option><option>funds</option></select></label>` : `<label class="field full">${h(w.input[k])}<input type="number" step="0.1" name="${k}" placeholder="leave empty for a normal close"/></label>`).join("")}<div class="full row"><span class="spacer"></span><button type="button" class="btn ghost" data-cancel>Cancel</button><button class="btn primary">${ic("play")}Run workflow</button></div></form>`);
  m.querySelector("#wf").onsubmit = (e) => {
    e.preventDefault();
    const input = Object.fromEntries([...new FormData(e.target)].filter(([, v]) => v !== ""));
    if (input.shock) input.shock = Number(input.shock);
    m.remove();
    runWorkflow(w.id, input);
  };
}

// ---------------- AUTOMATIONS ----------------
VIEWS.automations = {
  mount(el) {
    el.innerHTML = `
    <div class="grid stack-md" style="grid-template-columns:minmax(0,1fr) 360px;align-items:start">
      <section class="card"><div class="hd"><h2>Automation rules</h2><span class="sub">Event and schedule triggers → workflows</span></div><div class="list" id="au-list"></div></section>
      <section class="card"><div class="hd"><h2>Controls</h2></div><form id="au-settings" class="grid" style="gap:14px"></form></section>
    </div>`;
  },
  async load() {
    const d = await api.get("/view/automations");
    if (S.view !== "automations") return;
    const wf = Object.fromEntries(d.workflows.map((w) => [w.id, w.name]));
    const every = (m) => (m % 10080 === 0 ? `every ${m / 10080 === 1 ? "week" : `${m / 10080} weeks`}` : m % 1440 === 0 ? `every ${m / 1440 === 1 ? "day" : `${m / 1440} days`}` : m % 60 === 0 ? `every ${m / 60 === 1 ? "hour" : `${m / 60} hours`}` : `every ${m} min`);
    $("#au-list").innerHTML = d.automations.map((a) => `<div class="li" style="padding:14px 4px;align-items:flex-start"><div class="ic">${ic(a.trigger.type === "event" ? "bolt" : "clock")}</div><div class="grow"><div class="t1" style="white-space:normal">${h(a.name)}</div><div class="t2" style="white-space:normal">${h(a.description)}</div><div class="row wrap" style="margin-top:8px"><span class="chip">${a.trigger.type === "event" ? `On event · <span class="mono">${h(a.trigger.event)}</span>` : `Schedule · ${every(a.trigger.everyMinutes)}`}</span><span class="small muted">→ ${h(wf[a.workflowId])}</span><span class="small faint">· ${a.runs} runs${a.lastRun ? ` · last ${ago(a.lastRun)}` : ""}</span>${a.lastRunId ? `<a href="#" data-ref="${a.lastRunId}" class="small">last run</a>` : ""}</div></div>${a.trigger.type === "schedule" ? `<select data-every="${a.id}" aria-label="Interval">${[[5, "5 min"], [15, "15 min"], [60, "Hourly"], [1440, "Daily"], [10080, "Weekly"]].map(([v, l]) => `<option value="${v}" ${a.trigger.everyMinutes === v ? "selected" : ""}>${l}</option>`).join("")}</select>` : ""}<button class="btn sm" data-runnow="${a.id}">${ic("play")}Run now</button><label class="toggle"><input type="checkbox" data-auto="${a.id}" ${a.enabled ? "checked" : ""} aria-label="Enable ${h(a.name)}"/><span></span></label></div>`).join("");
    $$("[data-auto]").forEach((x) => (x.onchange = () => api.put(`/automations/${x.dataset.auto}`, { enabled: x.checked }).then(() => toast(`Automation ${x.checked ? "enabled" : "paused"}.`, "good")).catch(fail)));
    $$("[data-every]").forEach((x) => (x.onchange = () => api.put(`/automations/${x.dataset.every}`, { everyMinutes: Number(x.value) }).then(() => toast("Schedule updated.", "good")).catch(fail)));
    $$("[data-runnow]").forEach((b) => (b.onclick = async () => { try { const r = await api.post(`/automations/${b.dataset.runnow}/run`); toast(`<b>Started</b> · ${h(r.runId)}`, "good", r.runId); openRun(r.runId); } catch (e) { fail(e); } }));
    const s = d.settings, f = $("#au-settings");
    if (f.contains(document.activeElement)) return; // don't clobber what the user is typing
    f.innerHTML = `
      <div class="row"><div style="flex:1"><b>Live claim feed</b><div class="small muted">Simulates customers submitting claims</div></div><label class="toggle"><input type="checkbox" name="simulation" ${s.simulation ? "checked" : ""}/><span></span></label></div>
      <label class="field">New claim every (seconds)<input type="number" name="simulationSeconds" min="15" value="${s.simulationSeconds}"/></label>
      <label class="field">Agent payout authority (AED)<input type="number" name="autoApproveLimit" min="0" step="1000" value="${s.autoApproveLimit}"/></label>
      <label class="field">High-risk threshold (fraud score)<input type="number" name="highRiskThreshold" min="1" max="99" value="${s.highRiskThreshold}"/></label>
      <div class="row"><div style="flex:1"><b>Human approval for production fixes</b><div class="small muted">Policy scans ask before changing prod</div></div><label class="toggle"><input type="checkbox" name="humanApprovalForProdRemediation" ${s.humanApprovalForProdRemediation ? "checked" : ""}/><span></span></label></div>
      <div class="row"><button type="button" class="btn bad" id="reset">Reset demo data</button><span class="spacer"></span><button class="btn primary">Save</button></div>`;
    f.onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(f);
      try {
        await api.put("/settings", { simulation: fd.has("simulation"), humanApprovalForProdRemediation: fd.has("humanApprovalForProdRemediation"), simulationSeconds: Number(fd.get("simulationSeconds")), autoApproveLimit: Number(fd.get("autoApproveLimit")), highRiskThreshold: Number(fd.get("highRiskThreshold")) });
        toast("Settings saved.", "good"); refreshBoot();
      } catch (err) { fail(err); }
    };
    $("#reset").onclick = async () => { if (!confirm("Reset all claims, runs, approvals and audit entries to the demo seed?")) return; await api.post("/reset"); S.knownClaims.clear(); toast("Demo data reset.", "good"); refreshBoot(); load(); };
  },
};

// ---------------- INBOX ----------------
VIEWS.inbox = {
  mount(el) {
    el.innerHTML = `
    <section class="card glow"><div class="hd"><h2>Pending approvals</h2><span class="sub">Agents pause here for a human decision</span></div><div class="list" id="i-pending"></div></section>
    <div class="grid g2">
      <section class="card"><div class="hd"><h2>Alerts</h2><span class="spacer"></span><div class="seg" id="i-alert-f"><button data-v="open" class="on">Open</button><button data-v="">All</button></div></div><div class="list" id="i-alerts" style="max-height:520px;overflow:auto"></div></section>
      <section class="card"><div class="hd"><h2>Decision history</h2></div><div class="table-wrap" style="max-height:520px" id="i-history"></div></section>
    </div>`;
    S.alertF = "open";
    $$("#i-alert-f button").forEach((b) => (b.onclick = () => { S.alertF = b.dataset.v; $$("#i-alert-f button").forEach((x) => x.classList.toggle("on", x === b)); load(); }));
  },
  async load() {
    const d = await api.get("/view/inbox");
    if (S.view !== "inbox") return;
    const pend = d.approvals.filter((a) => a.status === "pending");
    $("#i-pending").innerHTML = pend.length ? pend.map((a) => `<div class="li" style="align-items:flex-start;padding:12px 4px"><div class="ic">${ic(a.kind === "claim_payout" ? "money" : a.kind === "access_revoke" ? "user" : "shield")}</div><div class="grow"><div class="t1" style="white-space:normal">${h(a.title)}</div><div class="t2" style="white-space:normal">${h(a.detail)}</div><div class="small faint" style="margin-top:4px">Requested by ${h(a.requestedBy)} · ${ago(a.createdAt)} · <a href="#" data-ref="${a.runId}">${a.runId}</a>${a.ref?.startsWith("CLM") ? ` · <a href="#" data-ref="${a.ref}">${a.ref}</a>` : ""}</div></div><button class="btn sm good" data-apr="${a.id}" data-d="approve">${ic("check")}Approve</button><button class="btn sm bad" data-apr="${a.id}" data-d="reject">${ic("x")}Reject</button></div>`).join("") : `<div class="empty">${ic("check", 'style="width:28px;height:28px;color:#4ade80"')}<div>Nothing waiting for you.</div></div>`;
    $$("#i-pending [data-apr]").forEach((b) => (b.onclick = () => decide(b.dataset.apr, b.dataset.d)));
    const al = d.alerts.filter((a) => !S.alertF || a.status === S.alertF);
    $("#i-alerts").innerHTML = al.length ? al.map(alertLi).join("") : '<div class="empty small">No alerts.</div>';
    bindAlerts($("#i-alerts"));
    const hist = d.approvals.filter((a) => a.status !== "pending");
    $("#i-history").innerHTML = hist.length ? `<table class="t"><thead><tr><th>Request</th><th>Decision</th><th>By</th><th>When</th></tr></thead><tbody>${hist.map((a) => `<tr><td>${h(a.title)}</td><td>${pill(a.status)}</td><td>${h(a.decidedBy || "—")}</td><td class="muted">${ago(a.decidedAt || a.createdAt)}</td></tr>`).join("")}</tbody></table>` : '<div class="empty small">No decisions yet.</div>';
  },
};

// ---------------- CONNECT (MCP) ----------------
VIEWS.connect = {
  mount(el) {
    const url = `${location.origin}/mcp`;
    const local = /localhost|127\.0\.0\.1/.test(location.hostname);
    el.innerHTML = `
    <div class="grid stack-md" style="grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);align-items:start">
      <section class="card glow"><div class="hd"><h2>Register on UnifyApps</h2><span class="spacer"></span><a class="btn sm" href="https://orbit.uat.unifyapps.com/p/0/mcp-servers/custom" target="_blank" rel="noopener">Open MCP servers ↗</a></div>
        ${local ? `<div class="card" style="border-color:rgba(251,179,21,.5);margin-bottom:12px"><b style="color:var(--warning)">This page is on ${h(location.host)}.</b><div class="small muted">UnifyApps runs in the cloud and can't reach localhost. Deploy this repo (Render blueprint or Docker) and use the public URL, or expose this port with a tunnel.</div></div>` : ""}
        <ol class="steps-ol">
          <li>In UnifyApps, open <b>MCP Servers → Custom</b> and choose <b>Add MCP server</b>.</li>
          <li>Name: <b>Orbit Command Center</b>. Transport: <b>Streamable HTTP</b>.</li>
          <li>Server URL:<div class="code" style="margin-top:6px"><span id="mcp-url">${h(url)}</span><button class="btn sm copy" data-copy="${h(url)}">${ic("copy")}Copy</button></div><div class="small muted" style="margin-top:6px">If the form only offers SSE, use <span class="mono">${h(url)}/sse</span>.</div></li>
          <li>Authentication: <span id="mcp-auth"></span></li>
          <li>Save, then <b>Test / Discover tools</b>. You should see <b id="mcp-n">…</b> tools, 6 resources and 3 prompts.</li>
          <li>Attach the server to a UnifyApps agent or use its tools as steps in a UnifyApps workflow. Every call shows up here in the audit trail as <span class="mono">MCP: &lt;client&gt;</span>.</li>
        </ol>
      </section>
      <section class="card"><div class="hd"><h2>Test the endpoint</h2></div>
        <div class="row wrap"><input type="text" id="mcp-token" placeholder="Bearer token (only if ORBIT_MCP_TOKEN is set)" style="flex:1"/><button class="btn primary" id="mcp-test">${ic("play")}Run handshake</button></div>
        <div id="mcp-out" class="small" style="margin-top:12px"></div>
        <div class="eyebrow" style="margin:16px 0 6px">Config for other MCP clients</div>
        <div class="code" id="mcp-json"></div>
      </section>
    </div>
    <section class="card"><div class="hd"><h2>Tool catalogue</h2><span class="sub" id="mcp-sub"></span></div><div class="grid g2" id="mcp-tools"></div></section>`;
    $$("[data-copy]").forEach((b) => (b.onclick = () => navigator.clipboard?.writeText(b.dataset.copy).then(() => toast("Copied.", "good"))));
    $("#mcp-test").onclick = async () => {
      const out = $("#mcp-out");
      const tok = $("#mcp-token").value.trim();
      const headers = { "content-type": "application/json", accept: "application/json, text/event-stream", ...(tok ? { authorization: `Bearer ${tok}` } : {}) };
      out.innerHTML = '<span class="muted">Connecting…</span>';
      try {
        const t0 = performance.now();
        const r1 = await fetch("/mcp", { method: "POST", headers, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "orbit-connect-test", version: "1" } } }) });
        if (r1.status === 401) throw new Error("401 Unauthorized — enter the ORBIT_MCP_TOKEN value");
        const init = await r1.json();
        const sid = r1.headers.get("mcp-session-id");
        const r2 = await fetch("/mcp", { method: "POST", headers: { ...headers, ...(sid ? { "mcp-session-id": sid } : {}) }, body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }) });
        const list = await r2.json();
        out.innerHTML = `<div class="row wrap">${pill("completed", "Connected")}<span class="muted">${h(init.result.serverInfo.title)} v${h(init.result.serverInfo.version)} · protocol ${h(init.result.protocolVersion)} · ${list.result.tools.length} tools · ${Math.round(performance.now() - t0)} ms</span></div>`;
      } catch (e) { out.innerHTML = `${pill("failed", "Failed")} <span style="color:#ff7a7b">${h(e.message)}</span>`; }
    };
  },
  async load() {
    const d = await api.get("/mcp-info");
    if (S.view !== "connect") return;
    $("#mcp-n").textContent = d.tools.length;
    $("#mcp-auth").innerHTML = d.auth ? `<b>API key / bearer token</b> — header <span class="mono">Authorization: Bearer &lt;ORBIT_MCP_TOKEN&gt;</span> (or <span class="mono">x-api-key</span>).` : `<b>None</b> right now. For a public deployment set <span class="mono">ORBIT_MCP_TOKEN</span> on the server and add it here as a bearer token.`;
    $("#mcp-json").textContent = JSON.stringify({ mcpServers: { orbit: { type: "http", url: `${location.origin}/mcp`, ...(d.auth ? { headers: { Authorization: "Bearer ${ORBIT_MCP_TOKEN}" } } : {}) } } }, null, 2);
    $("#mcp-sub").textContent = `${d.tools.length} tools · ${d.tools.filter((t) => t.readOnly).length} read-only · ${n0(d.calls)} MCP calls so far`;
    const groups = {};
    for (const t of d.tools) (groups[t.domain] ||= []).push(t);
    $("#mcp-tools").innerHTML = Object.entries(groups).map(([g, ts]) => `<div><div class="eyebrow" style="margin-bottom:6px">${h(g)}</div><div class="list">${ts.map((t) => `<div class="li" style="align-items:flex-start"><span class="mono" style="min-width:170px;color:#7cc0ff">${h(t.name)}</span><div class="grow"><div class="t2" style="white-space:normal">${h(t.description)}</div></div><span class="chip">${t.readOnly ? "read" : "write"}</span></div>`).join("")}</div></div>`).join("");
  },
};

// ---------------- COPILOT ----------------
function openCopilot() {
  const render = () => {
    const box = $("#chat");
    if (!box) return;
    box.innerHTML = S.chat.length ? S.chat.map((m) => `<div class="msg ${m.role === "user" ? "user" : "bot"}">${m.role === "user" ? h(m.content) : md(m.content)}${m.tools?.length ? `<div class="tools">${[...new Set(m.tools)].map((t) => `<span class="chip mono">${h(t)}</span>`).join("")}</div>` : ""}</div>`).join("") : `<div class="muted small">Ask about claims, fraud, governance, the fund or approvals. Orbit uses the same ${S.boot?.ai ? "tools and Claude" : "tools (keyword mode)"} as the agents.</div>`;
    box.parentElement.scrollTop = 1e9;
  };
  const w = drawer(`${ic("spark", 'style="width:18px;height:18px;vertical-align:-3px;color:var(--accent-2)"')} Ask Orbit`, `<div class="suggest" id="sugg">${["Which open claims are highest risk and why?", "Summarise our governance posture", "How is the fund doing vs CDI?", "What approvals are waiting for me?", "Run a policy scan"].map((s) => `<button>${h(s)}</button>`).join("")}</div><div class="chat" id="chat"></div>`, { actions: S.boot?.ai ? `<span class="pill good">Claude</span>` : `<span class="pill neutral">Keyword mode</span>` });
  const comp = document.createElement("form");
  comp.className = "composer";
  comp.innerHTML = `<input type="text" placeholder="Ask anything… e.g. why was CLM-24117 flagged?" aria-label="Question"/><button class="btn primary">Send</button>`;
  w.querySelector(".drawer").appendChild(comp);
  const ask = async (q) => {
    if (!q) return;
    S.chat.push({ role: "user", content: q });
    S.chat.push({ role: "assistant", content: "_Thinking…_", pending: true });
    render();
    try {
      const r = await api.post("/copilot", { question: q, history: S.chat.filter((m) => !m.pending).slice(0, -1).map(({ role, content }) => ({ role, content })) });
      S.chat.pop();
      S.chat.push({ role: "assistant", content: r.answer || "(no answer)", tools: r.tools });
    } catch (e) { S.chat.pop(); S.chat.push({ role: "assistant", content: `Sorry — ${e.message}` }); }
    render();
  };
  comp.onsubmit = (e) => { e.preventDefault(); const i = comp.querySelector("input"); const q = i.value.trim(); i.value = ""; ask(q); };
  $$("#sugg button", w).forEach((b) => (b.onclick = () => ask(b.textContent)));
  render();
  comp.querySelector("input").focus();
}

// ---------------- start ----------------
shell();
await refreshBoot();
addEventListener("hashchange", () => { closeDrawer(); route(); });
route();
live();
setInterval(refreshBoot, 30000);
