import { useI18n } from "../i18n.js";
import { api } from "../api.js";
import Icon from "./Icon.jsx";
import { VerifyPill } from "./NoShot.jsx";
import { useEffect, useRef } from "react";
import { VERIFY, verificationOf, appIdOf, pendingQueue, queueBreakdown } from "../lib/verify.js";
import { localized } from "./common.jsx";

// Control Tower: entries saved before the demo was verified, plus possible duplicates (never merged automatically).
export default function VerifyQueue({ items, onOpen, toast, canEdit }) {
  const { t, lang, date, num } = useI18n();
  const pending = pendingQueue(items).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const ref = useRef(null);
  useEffect(() => { if (window.__scrollToQueue && ref.current) { window.__scrollToQueue = false; ref.current.scrollIntoView({ block: "start" }); } }, [pending.length]);
  const dupes = api.duplicates();
  if (!canEdit) return null;
  return (
    <>
      <div className="panel span-12 queue-panel" ref={ref} id="verification-queue">
        <h3>{t("queue_title")} <span className="queue-head"><span className="pill queue-total">{num(pending.length)}</span>{queueBreakdown(pending).map(({ status, count }) => count ? <span key={status} className={`vpill v-${status}`}>{num(count)} · {t(`v_${status}`)}</span> : null)}</span></h3>
        <p className="muted queue-rule">{t("queue_rule")}</p>
        {pending.length === 0 ? <p className="muted" style={{ margin: 0 }}>{t("queue_empty")}</p> : (
          <div className="queue-list">
            {pending.map((u) => {
              const v = verificationOf(u);
              return (
                <div key={u.id} className="queue-item">
                  <div className="queue-main">
                    <button className="inline-link queue-title" onClick={() => onOpen(u.id)}>{localized(u, lang, "title") || u.url}</button>
                    <span className="queue-url">{u.url}</span>
                    <span className="queue-meta">
                      {appIdOf(u.url) && <span className="pill">{appIdOf(u.url)}</span>}
                      {u.slackSource ? <a className="inline-link" href={u.slackSource} target="_blank" rel="noreferrer"><Icon name="link" size={12} /> {t("slack_source")}</a> : <span className="muted">{t("no_slack")}</span>}
                      <span className="muted">· {date(u.createdAt)}</span>
                      {["queued", "processing"].includes(u.status) && <span className="muted">· {t("processing")}</span>}
                      {u.status === "failed" && <span className="pill pill-red">{t("failed")}</span>}
                    </span>
                  </div>
                  <div className="queue-actions">
                    <label className="sr" htmlFor={`q-${u.id}`}>{t("status")}</label>
                    <select id={`q-${u.id}`} className={`select v-select v-${v}`} value={v} onChange={(e) => api.setVerification(u.id, e.target.value).then(() => toast(t("toast_saved")))}>
                      {VERIFY.map((s) => <option key={s} value={s}>{t(`v_${s}`)}</option>)}
                    </select>
                    <button className="btn btn-sm" onClick={() => onOpen(u.id)}>{t("open")}</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      {dupes.length > 0 && (
        <div className="panel span-12">
          <h3>{t("dupes_title")} <span className="pill pill-gold">{num(dupes.length)}</span></h3>
          <p className="muted" style={{ margin: "0 0 12px", fontSize: 14 }}>{t("dupes_help")}</p>
          <div className="queue-list">
            {dupes.map((g, i) => (
              <div key={i} className="queue-item">
                <div className="queue-main"><span className="pill">{appIdOf(g[0].url) || g[0].url}</span></div>
                <div className="queue-actions" style={{ flexWrap: "wrap" }}>{g.map((u) => <button key={u.id} className="btn btn-sm" onClick={() => onOpen(u.id)}>{localized(u, lang, "title") || u.id} <VerifyPill status={verificationOf(u)} /></button>)}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
