import { useEffect, useMemo, useState } from "react";
import { useI18n } from "../i18n.js";
import { api } from "../api.js";
import Icon from "./Icon.jsx";
import { ROI_FIELDS } from "../lib/roi.js";

// "The customer liked it": a short workshop that turns the customer's own numbers into a hypothesis ROI.
export default function RoiCase({ uc, canEdit, toast }) {
  const { t, lang, money, num } = useI18n();
  const saved = uc.roiCase;
  const [open, setOpen] = useState(false);
  const [questions, setQuestions] = useState(saved?.questions || null);
  const [inputs, setInputs] = useState(saved?.inputs || uc.roi?.inputs || {});
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const live = useMemo(() => api.computeRoi(inputs), [inputs]);

  useEffect(() => { if (saved) { setQuestions(saved.questions); setInputs(saved.inputs); } }, [saved?.at]);

  const start = async () => {
    setOpen(true); setErr("");
    if (questions) return;
    setBusy("questions");
    try {
      const q = await api.roiQuestions(uc.id, lang);
      setQuestions(q);
      setInputs(Object.fromEntries(q.map((x) => [x.key, x.default])));
    } catch (e) { setErr(e.message || String(e.code)); }
    finally { setBusy(""); }
  };
  const save = async () => {
    setBusy("save"); setErr("");
    try { await api.saveRoiCase(uc.id, { inputs, questions, lang }); toast(t("toast_saved")); setOpen(false); }
    catch (e) { setErr(e.message || String(e.code)); }
    finally { setBusy(""); }
  };
  const result = open ? live : saved?.result;

  return (
    <div className="panel roi-case">
      <h3>{t("roi_case_title")} {saved && <span className="pill pill-green"><Icon name="check" size={12} /> {t("customer_interested")}</span>}</h3>
      {!open && !saved && (
        <>
          <p className="muted" style={{ margin: "0 0 14px" }}>{t("roi_case_intro")}</p>
          {canEdit && <button className="btn btn-primary" onClick={start}><Icon name="star" size={16} /> {t("roi_case_start")}</button>}
        </>
      )}
      {result && (
        <div className="roi-case-result">
          <div className="metrics">
            <div className="metric"><b>{money(result.benefit)}</b><span>{t("annual_benefit")}</span></div>
            <div className="metric"><b>{result.payback == null ? "—" : `${num(result.payback, { maximumFractionDigits: 1 })} ${t("months")}`}</b><span>{t("payback")}</span></div>
            <div className="metric"><b>{result.roi3 == null ? "—" : `${num(Math.round(result.roi3))}%`}</b><span>{t("roi_3y")}</span></div>
            <div className="metric"><b>{num(result.hours, { notation: "compact" })}</b><span>{t("kpi_hours")}</span></div>
          </div>
          {!open && saved?.hypothesis && <p className="hypothesis">{saved.hypothesis}</p>}
          {!open && saved?.risks?.length > 0 && <><h3 style={{ marginTop: 14 }}>{t("validate_in_pilot")}</h3><ul className="list">{saved.risks.map((r) => <li key={r}>{r}</li>)}</ul></>}
        </div>
      )}
      {!open && saved && canEdit && <button className="btn btn-sm" style={{ marginTop: 12 }} onClick={start}><Icon name="edit" size={14} /> {t("roi_case_edit")}</button>}
      {open && (
        <div className="form-grid" style={{ marginTop: 16 }}>
          {busy === "questions" && <div className="row muted"><span className="spinner" /> {t("roi_case_preparing")}</div>}
          {questions?.map((q) => {
            const f = ROI_FIELDS.find((x) => x.key === q.key);
            return (
              <div key={q.key} className="roi-q">
                <label className="roi-q-label" htmlFor={`roi-${q.key}`}>{q.question}</label>
                {q.help && <small className="muted">{q.help}</small>}
                <div className="row" style={{ flexWrap: "nowrap" }}>
                  <input id={`roi-${q.key}`} className="input" type="number" min="0" max={f?.max} step="any" value={inputs[q.key] ?? ""} onChange={(e) => setInputs({ ...inputs, [q.key]: e.target.value })} />
                  <span className="pill" style={{ flexShrink: 0 }}>{f?.unit}</span>
                </div>
              </div>
            );
          })}
          {questions && (
            <div className="row">
              <button className="btn btn-primary" disabled={busy === "save"} onClick={save}>{busy === "save" ? <span className="spinner" /> : <Icon name="spark" size={16} />} {t("roi_case_save")}</button>
              <button className="btn btn-ghost" onClick={() => setOpen(false)}>{t("cancel")}</button>
            </div>
          )}
        </div>
      )}
      {err && <div className="drop-error" role="alert">{err}</div>}
    </div>
  );
}
