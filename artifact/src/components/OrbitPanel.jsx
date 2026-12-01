import { useState } from "react";
import { useI18n } from "../i18n.js";
import { api } from "../api.js";
import Icon from "./Icon.jsx";

// Settings panel: Orbit login status and the "Update from Orbit" job button.
export default function OrbitPanel({ items, toast, compact }) {
  const { t, date, num } = useI18n();
  const [busy, setBusy] = useState(false);
  const o = api.orbit();
  const missing = items.filter((u) => u.status === "ready" && !u.example && !u.screenshot).length;
  const running = o && ["requested", "running"].includes(o.status);
  const run = async () => {
    setBusy(true);
    try { await api.requestOrbitUpdate(); toast(t("orbit_started")); }
    catch (e) { toast(e.code === "not_granted" || e.code === "consent_required" ? t("orbit_allow") : e.message || String(e.code)); }
    finally { setBusy(false); }
  };
  const tone = !o ? "" : o.status === "done" ? "pill-green" : o.status === "needs_login" || o.status === "login_failed" ? "pill-red" : "pill-cyan";
  if (compact) {
    if (!o || !running) return null;
    return <div className="orbit-strip"><span className="spinner" /> {t("orbit_running")} <span className="muted">· {o.message}</span></div>;
  }
  return (
    <div className="panel">
      <div className="setting">
        <div>
          <h4>{t("orbit_title")}</h4>
          <p>{t("orbit_sub")}</p>
        </div>
        <button className="btn btn-primary" disabled={busy || running} onClick={run}>{busy || running ? <span className="spinner" /> : <Icon name="refresh" size={16} />} {t("orbit_button")}</button>
      </div>
      <div className="orbit-status">
        <span className={`pill ${tone}`}>{o ? t(o.status === "running" ? "orbit_running_s" : `orbit_${o.status}`) : t("orbit_never")}</span>
        {o?.message && <span className="muted">{o.message}</span>}
        {o?.finishedAt && <span className="muted">· {date(o.finishedAt)}</span>}
        <span className="muted" style={{ marginInlineStart: "auto" }}>{num(missing)} {t("orbit_missing")}</span>
      </div>
      {(!o || o.status === "needs_login" || o.status === "login_failed") && (
        <ol className="orbit-steps">
          <li>{t("orbit_step1")}</li>
          <li>{t("orbit_step2")}</li>
          <li>{t("orbit_step3")}</li>
        </ol>
      )}
    </div>
  );
}
