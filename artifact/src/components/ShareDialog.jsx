import { useEffect, useState } from "react";
import { useI18n } from "../i18n.js";
import { api } from "../api.js";
import Icon from "./Icon.jsx";

export const SHARE_PAGE = "https://claude.ai/artifact/CVVH6FN15QLHhkTvkxTNg8";
const B32 = "abcdefghijklmnopqrstuvwxyz234567";
function b32(bytes) { let bits = 0, val = 0, out = ""; for (const b of bytes) { val = (val << 8) | b; bits += 8; while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; } } if (bits) out += B32[(val << (5 - bits)) & 31]; return out; }
const token = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => B32[b & 31]).join("") + Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join("");
const PRESETS = [["24h", 1], ["3d", 3], ["7d", 7], ["30d", 30]];

export default function ShareDialog({ uc, onClose }) {
  const { t, tx } = useI18n();
  const [real, setReal] = useState(null);
  const [client, setClient] = useState("");
  const [preset, setPreset] = useState("7d");
  const [custom, setCustom] = useState("");
  const [href, setHref] = useState("");
  useEffect(() => { api.get(uc.id, true).then((r) => { setReal(r); setClient(r.customer?.name || ""); }); }, [uc.id]);
  useEffect(() => { const k = (e) => e.key === "Escape" && onClose(); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, []);

  const expiry = () => {
    if (preset === "custom") return custom ? new Date(custom) : null;
    const days = PRESETS.find((p) => p[0] === preset)[1];
    return new Date(Date.now() + days * 864e5);
  };
  const exp = expiry();
  const valid = real && exp && exp.getTime() > Date.now() + 5 * 60000;

  const prepare = () => {
    const payload = {
      token: token(), url: real.url, title: real.title, title_ar: real.titleAr, summary: real.summary, summary_ar: real.summaryAr,
      client: client.trim(), type: real.type, chips: [...(real.verticals || []), ...(real.capabilities || []).slice(0, 3)].slice(0, 6),
      value: real.roiCase?.result?.benefit || real.roi?.annual_value_usd || 0, roi: real.roi?.headline || "", roi_ar: real.roi?.headline_ar || "", exp: exp.toISOString(),
    };
    setHref(`${SHARE_PAGE}#add-${b32(new TextEncoder().encode(JSON.stringify(payload)))}`);
  };

  return (
    <>
      <div className="overlay" style={{ zIndex: 70 }} onClick={onClose} />
      <div className="modal" role="dialog" aria-modal="true" aria-label={t("share_client")}>
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h2 style={{ margin: 0 }}>{t("share_client")}</h2>
          <button className="btn btn-sm btn-ghost btn-icon" onClick={onClose} aria-label={t("close")}><Icon name="close" size={16} /></button>
        </div>
        <p className="muted" style={{ margin: "8px 0 18px" }}>{t("share_intro")}</p>
        {!real ? <span className="spinner" /> : !href ? (
          <div className="form-grid">
            <div><label className="label" htmlFor="sh-client">{t("share_for")}</label><input id="sh-client" className="input" value={client} onChange={(e) => setClient(e.target.value)} /></div>
            <div>
              <span className="label">{t("share_expires")}</span>
              <div className="multi">
                {PRESETS.map(([k]) => <button key={k} type="button" className={`chip ${preset === k ? "on" : ""}`} aria-pressed={preset === k} onClick={() => setPreset(k)}>{t(`exp_${k}`)}</button>)}
                <button type="button" className={`chip ${preset === "custom" ? "on" : ""}`} aria-pressed={preset === "custom"} onClick={() => setPreset("custom")}>{t("exp_custom")}</button>
              </div>
              {preset === "custom" && <input id="sh-date" className="input" style={{ marginTop: 10 }} type="datetime-local" value={custom} onChange={(e) => setCustom(e.target.value)} />}
              {exp && <small className="muted" style={{ display: "block", marginTop: 8 }}>{t("share_until")} {exp.toLocaleString()}</small>}
            </div>
            <div className="share-preview"><b>{real.title}</b><span className="muted">{(real.verticals || []).map(tx).join(" · ")}</span></div>
            <button className="btn btn-primary" disabled={!valid} onClick={prepare}><Icon name="link" size={16} /> {t("share_prepare")}</button>
          </div>
        ) : (
          <div className="form-grid">
            <div className="share-steps">
              <div><b>1</b><span>{t("share_step1")}</span></div>
              <div><b>2</b><span>{t("share_step2")}</span></div>
              <div><b>3</b><span>{t("share_step3")}</span></div>
            </div>
            <a className="btn btn-primary" href={href} target="_blank" rel="noreferrer"><Icon name="ext" size={16} /> {t("share_open_manager")}</a>
            <small className="muted">{t("share_note")}</small>
          </div>
        )}
      </div>
    </>
  );
}
