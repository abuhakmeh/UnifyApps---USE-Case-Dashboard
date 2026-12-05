import { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n.js";
import { api } from "../api.js";
import Icon from "./Icon.jsx";
import NoShot from "./NoShot.jsx";
import { VerifyPill } from "./NoShot.jsx";
import { verificationOf, isOrbitLink } from "../lib/verify.js";
import { localized } from "./common.jsx";
import { parseLink } from "../lib/url.js";

export default function LinkDrop({ onCreated, canEdit, items = [], onOpen }) {
  const { t, lang } = useI18n();
  const [slack, setSlack] = useState("");
  const [url, setUrl] = useState("");
  const [more, setMore] = useState(false);
  const [customer, setCustomer] = useState("");
  const [typedCustomer, setTypedCustomer] = useState(false);
  const link = url.trim().length > 4 ? parseLink(url) : null;
  const dupe = link ? api.findDuplicate(link.href) : null;
  useEffect(() => { if (!typedCustomer) setCustomer(link?.customer || ""); }, [link?.customer]);
  const [notes, setNotes] = useState("");
  const [confidential, setConfidential] = useState(false);
  const [shot, setShot] = useState(null);
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const fileRef = useRef(null);

  useEffect(() => { if (!shot) { setPreview(""); return; } const u = URL.createObjectURL(shot); setPreview(u); return () => URL.revokeObjectURL(u); }, [shot]);
  useEffect(() => {
    const onPaste = (e) => {
      const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith("image/"));
      if (f) { setShot(f); setMore(true); e.preventDefault(); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, []);

  const takeFile = (f) => { if (f && f.type.startsWith("image/")) { setShot(f); setErr(""); } else if (f) setErr(t("shot_wrong_type")); };

  const submit = async (e) => {
    e.preventDefault();
    if (!url.trim()) return;
    setBusy(true); setErr("");
    const reset = () => { setUrl(""); setCustomer(""); setTypedCustomer(false); setNotes(""); setConfidential(false); setShot(null); setMore(false); setSlack(""); };
    try {
      if (dupe) {
        // Same Orbit app: add the new cover / notes / Slack source to the existing record, never a second record.
        await api.updateExisting(dupe.id, { screenshot: shot, notes: notes.trim(), slackSource: slack.trim() });
        reset(); onOpen?.(dupe.id); return;
      }
      const withProto = /^https?:\/\//i.test(url.trim()) ? url.trim() : `https://${url.trim()}`;
      await api.create({ url: withProto, customer: customer.trim(), customerDetected: !typedCustomer && customer.trim() === (link?.customer || ""), notes: notes.trim(), confidential, screenshot: shot, slackSource: slack.trim() });
      reset();
      onCreated();
    } catch (e2) {
      if (e2.code === "duplicate") setErr(t("dupe_found"));
      else setErr(e2.code === "too_large" ? t("shot_too_large") : e2.message || String(e2.code));
    } finally { setBusy(false); }
  };

  if (!canEdit) return null;
  return (
    <form onSubmit={submit}>
      <div className="drop">
        <div className="drop-inner">
          <div className="drop-icon"><Icon name="link" /></div>
          <label className="sr" htmlFor="drop-url">{t("drop_placeholder")}</label>
          <input id="drop-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder={t("drop_placeholder")} autoComplete="off" inputMode="url" />
          <button className="btn btn-primary" disabled={busy || !url.trim()}>
            {busy ? <span className="spinner" /> : <Icon name={dupe ? "refresh" : "spark"} />} {dupe ? t("update_existing") : t("drop_cta")}
          </button>
        </div>
      </div>
      {link && (
        <div className="link-preview">
          <div className="link-preview-art">{preview ? <img src={preview} alt="" /> : dupe?.screenshot ? <img src={dupe.screenshot} alt="" /> : <NoShot />}</div>
          <div className="link-preview-info">
            {dupe && (
              <div className="dupe-box" role="status">
                <b>{t("dupe_title")}</b>
                <button type="button" className="inline-link" onClick={() => onOpen?.(dupe.id)}>{localized(dupe, lang, "title") || dupe.url}</button>
                <VerifyPill status={verificationOf(dupe)} />
                <small className="muted">{t("dupe_help")}</small>
              </div>
            )}
            <span className="label">{t("detected")}</span>
            <div className="multi">
              {customer
                ? <span className="pill pill-gold"><Icon name="users" size={12} /> {customer}{!typedCustomer && <span className="muted"> · {t("from_link")}</span>}</span>
                : <span className="pill">{t("no_customer_in_link")}</span>}
              {link.env && <span className="pill pill-cyan">{link.env}</span>}
              {link.screen && <span className="pill pill-violet">{link.screen}</span>}
            </div>
            <span className="muted link-host">{link.host}</span>
          </div>
        </div>
      )}
      {(link || shot) && (
        <div className="shot-first">
          <div className="slack-row">
            <label className="label" htmlFor="drop-slack">{t("slack_source")}{dupe?.slackSource ? ` · ${t("slack_kept")}` : ""}</label>
            <input id="drop-slack" className="input" inputMode="url" value={slack} disabled={Boolean(dupe?.slackSource)} onChange={(e) => setSlack(e.target.value)} placeholder={dupe?.slackSource ? t("slack_already") : "https://yourteam.slack.com/archives/…"} />
          </div>
          {!dupe && link && <p className="muted verify-hint">{t("will_be_queued").replace("{s}", t(shot ? "v_ready" : isOrbitLink(link.href) ? "v_needs_signin" : "v_needs_screenshot"))}</p>}
          <div className="shot-drop" role="button" tabIndex={0}
            onClick={() => fileRef.current?.click()} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && fileRef.current?.click()}
            onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); takeFile(e.dataTransfer.files?.[0]); }}>
            {preview ? <img src={preview} alt="" className="shot-thumb" /> : <Icon name="upload" size={18} />}
            <span>{shot ? <><b>{shot.name || t("shot_pasted")}</b> · {t("shot_change")}</> : <><b>{t("shot_title_main")}</b> {t("shot_sub_main")}</>}</span>
            {shot && <button type="button" className="btn btn-sm btn-ghost" style={{ marginInlineStart: "auto" }} onClick={(e) => { e.stopPropagation(); setShot(null); }}>{t("remove")}</button>}
            <input ref={fileRef} id="drop-shot" type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={(e) => takeFile(e.target.files?.[0])} />
          </div>
        </div>
      )}
      <button type="button" className="drop-toggle" onClick={() => setMore(!more)} aria-expanded={more}>{more ? "−" : "+"} {t("drop_more")}</button>
      {more && (
        <div className="drop-extra">
          <input id="drop-customer" className="input" value={customer} onChange={(e) => { setCustomer(e.target.value); setTypedCustomer(true); }} placeholder={t("customer_hint")} />
          <label className="check"><input id="drop-confidential" type="checkbox" checked={confidential} onChange={(e) => setConfidential(e.target.checked)} /> {t("confidential")}</label>
          <textarea id="drop-notes" className="textarea full" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("notes_hint")} />
        </div>
      )}
      {err && <div className="drop-error" role="alert">{err}</div>}
    </form>
  );
}
