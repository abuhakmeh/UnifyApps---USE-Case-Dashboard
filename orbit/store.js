// Orbit Command Center state: claims, governance, funds, agents, workflow runs, approvals,
// automations, alerts and the audit trail. One durable JSON file (atomic writes) plus an
// in-process event bus that feeds the live UI stream and the automation engine.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { EventEmitter } from "node:events";
import { seed } from "./seed.js";

const DATA_DIR = path.resolve(process.env.DATA_DIR || "./data");
const FILE = path.join(DATA_DIR, "orbit.json");
fs.mkdirSync(DATA_DIR, { recursive: true });

export const bus = new EventEmitter();
bus.setMaxListeners(200);

const LIMITS = { audit: 3000, runs: 400, alerts: 500, claims: 600, documents: 200, notifications: 300 };

let state;
try {
  state = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : null;
} catch (e) {
  console.error("[orbit] could not read orbit.json, keeping a backup and reseeding:", e.message);
  fs.copyFileSync(FILE, `${FILE}.corrupt-${Date.now()}`);
  state = null;
}
if (!state || state.version !== 1) state = seed();

// Runs that were in flight when the process stopped can't continue: close them cleanly.
for (const r of state.runs) {
  if (r.status === "running" || r.status === "waiting_approval") {
    r.status = "interrupted";
    r.finishedAt = new Date().toISOString();
    r.log.push({ ts: r.finishedAt, kind: "note", text: "Server restarted while this run was in progress. Re-run it to continue." });
  }
}
for (const a of state.approvals) if (a.status === "pending" && !state.runs.find((r) => r.id === a.runId && r.status === "waiting_approval")) a.status = "expired";

let writing = Promise.resolve();
let dirty = false;
function persist() {
  if (dirty) return;
  dirty = true;
  setTimeout(() => {
    dirty = false;
    for (const [k, n] of Object.entries(LIMITS)) if (state[k]?.length > n) state[k] = state[k].slice(-n);
    const snapshot = JSON.stringify(state);
    writing = writing
      .then(async () => {
        await fs.promises.writeFile(`${FILE}.tmp`, snapshot);
        await fs.promises.rename(`${FILE}.tmp`, FILE);
      })
      .catch((e) => console.error("[orbit] persist failed", e));
  }, 150);
}
persist();

export const id = (prefix) => `${prefix}-${crypto.randomBytes(4).toString("hex")}`;
export const now = () => new Date().toISOString();

export const db = {
  get state() { return state; },
  save() { persist(); },
  emit(type, payload = {}) {
    const evt = { type, ts: now(), ...payload };
    bus.emit("event", evt);
    return evt;
  },
  audit(entry) {
    const e = { id: id("aud"), ts: now(), ...entry };
    state.audit.push(e);
    persist();
    bus.emit("event", { type: "audit", ts: e.ts, entry: e });
    return e;
  },
  alert({ severity = "warning", domain, title, detail, ref }) {
    const a = { id: id("alr"), ts: now(), severity, domain, title, detail, ref, status: "open" };
    state.alerts.push(a);
    persist();
    this.emit("alert.raised", { alert: a });
    return a;
  },
  notify(text, ref) {
    const n = { id: id("ntf"), ts: now(), text, ref, read: false };
    state.notifications.push(n);
    persist();
    this.emit("notification", { notification: n });
    return n;
  },
  reset() {
    state = seed();
    persist();
    this.emit("reset");
  },
};
