import { useEffect, useMemo, useState } from "react";
import { useI18n } from "../i18n.js";
import { api } from "../api.js";

// Flat context graph (no WebGL): use cases on the inner ring, the things they connect to on the outer ring.
const COLORS = { usecase: "#8b7cff", vertical: "#22d3ee", type: "#f472b6", customer: "#e9c46a", integration: "#34d399" };
const KINDS = ["usecase", "vertical", "type", "customer", "integration"];
const W = 1000, H = 640, CX = W / 2, CY = H / 2;

export default function Graph2D({ items, onOpen }) {
  const { t } = useI18n();
  const [data, setData] = useState(null);
  const [hidden, setHidden] = useState({});
  const [sel, setSel] = useState(null);
  const sig = items.filter((u) => u.status === "ready").map((u) => u.id + u.updatedAt).join("|");
  useEffect(() => { api.graph().then(setData); }, [sig]);

  const pos = useMemo(() => {
    if (!data) return new Map();
    const inner = data.nodes.filter((n) => n.kind === "usecase");
    const outer = data.nodes.filter((n) => n.kind !== "usecase").sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || a.label.localeCompare(b.label));
    const m = new Map();
    inner.forEach((n, i) => { const a = (i / Math.max(1, inner.length)) * Math.PI * 2 - Math.PI / 2; m.set(n.id, [CX + Math.cos(a) * 150, CY + Math.sin(a) * 120]); });
    outer.forEach((n, i) => { const a = (i / Math.max(1, outer.length)) * Math.PI * 2 - Math.PI / 2; m.set(n.id, [CX + Math.cos(a) * 420, CY + Math.sin(a) * 270]); });
    return m;
  }, [data]);

  if (!data) return <div className="graph2d-wrap"><span className="spinner" /></div>;
  const visible = (n) => !hidden[n.kind];
  const byId = new Map(data.nodes.map((n) => [n.id, n]));
  const near = sel ? new Set([sel.id, ...data.links.flatMap((l) => (l.source === sel.id ? [l.target] : l.target === sel.id ? [l.source] : []))]) : null;
  const neighbors = sel ? [...near].filter((id) => id !== sel.id).map((id) => byId.get(id)) : [];

  return (
    <div className="graph2d-wrap">
      <div className="graph-legend">
        {KINDS.map((k) => (
          <button key={k} className={`pill ${hidden[k] ? "off" : ""}`} aria-pressed={!hidden[k]} onClick={() => setHidden({ ...hidden, [k]: !hidden[k] })}>
            <span className="dot" style={{ color: COLORS[k] }} /> {t(`legend_${k}`)}
          </button>
        ))}
      </div>
      {data.nodes.length === 0 ? <div className="empty"><div className="orb" /><h3>{t("empty_title")}</h3></div> : (
        <div className="graph2d-scroll">
          <svg viewBox={`0 0 ${W} ${H}`} className="graph2d" role="img" aria-label={t("graph_title")}>
            {data.links.map((l, i) => {
              const a = byId.get(l.source), b = byId.get(l.target);
              if (!visible(a) || !visible(b)) return null;
              const [x1, y1] = pos.get(l.source), [x2, y2] = pos.get(l.target);
              const on = !near || (near.has(l.source) && near.has(l.target));
              return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke="#8b9cff" strokeOpacity={on ? (near ? 0.8 : 0.3) : 0.06} strokeWidth={near && on ? 2 : 1} />;
            })}
            {data.nodes.filter(visible).map((n) => {
              const [x, y] = pos.get(n.id);
              const r = (n.kind === "usecase" ? 9 : 12) + Math.min(n.weight, 8);
              const dim = near && !near.has(n.id);
              const right = x >= CX;
              return (
                <g key={n.id} className="g2-node" transform={`translate(${x} ${y})`} opacity={dim ? 0.25 : 1} tabIndex={0} role="button" aria-label={n.label}
                  onClick={() => setSel(sel?.id === n.id ? null : n)} onKeyDown={(e) => e.key === "Enter" && setSel(n)}>
                  <circle r={r + 6} fill={COLORS[n.kind]} fillOpacity=".15" />
                  <circle r={r} fill={COLORS[n.kind]} stroke="#fff" strokeOpacity={sel?.id === n.id ? 1 : 0.2} strokeWidth={sel?.id === n.id ? 3 : 1} />
                  <text x={n.kind === "usecase" ? 0 : right ? r + 8 : -r - 8} y={n.kind === "usecase" ? r + 18 : 5} textAnchor={n.kind === "usecase" ? "middle" : right ? "start" : "end"} fill="#e6e8ff" fontSize={n.kind === "usecase" ? 12 : 13} fontWeight={n.kind === "usecase" ? 500 : 600}>{n.label.length > 26 ? n.label.slice(0, 25) + "…" : n.label}</text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
      {sel && (
        <div className="graph-side">
          <span className="pill" style={{ background: "transparent", color: "#dfe2ff" }}>{t(`legend_${sel.kind}`)}</span>
          <h3 style={{ margin: "10px 0 6px", fontFamily: "var(--display)", fontSize: 20 }}>{sel.label}</h3>
          {sel.useCaseId && <button className="btn btn-primary btn-sm" style={{ margin: "8px 0 14px" }} onClick={() => onOpen(sel.useCaseId)}>{t("open_profile")}</button>}
          <div style={{ fontSize: 12, textTransform: "uppercase", letterSpacing: 1, color: "#8f95c7", margin: "10px 0 8px" }}>{neighbors.length} {t("connections")}</div>
          <div style={{ display: "grid", gap: 6 }}>
            {neighbors.map((n) => (
              <button key={n.id} className="btn btn-sm" style={{ justifyContent: "flex-start", color: "#eef0ff", background: "rgba(255,255,255,.06)", borderColor: "rgba(255,255,255,.1)" }} onClick={() => (n.useCaseId ? onOpen(n.useCaseId) : setSel(n))}>
                <span className="dot" style={{ color: COLORS[n.kind] }} /> {n.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
