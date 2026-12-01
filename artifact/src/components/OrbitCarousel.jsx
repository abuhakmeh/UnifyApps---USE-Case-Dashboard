import { useEffect, useRef } from "react";
import { useI18n } from "../i18n.js";
import DashboardArt from "./DashboardArt.jsx";
import { localized, useCustomerName } from "./common.jsx";

// The hero's "orbit": real use-case cards circling the core in 3D. Drag to spin, click to open.
export default function OrbitCarousel({ items, onOpen }) {
  const { t, tx, lang, money } = useI18n();
  const custName = useCustomerName();
  const ring = useRef(null);
  const st = useRef({ angle: 0, vel: 0.12, drag: null, moved: 0, hover: false });
  const ready = items.filter((u) => u.status === "ready");
  const cards = [...ready.filter((u) => u.featured), ...ready.filter((u) => !u.featured)].slice(0, 10);
  const list = cards.length >= 5 ? cards : [...cards, ...Array.from({ length: Math.max(0, 6 - cards.length) }, (_, i) => ({ ghost: true, id: `g${i}` }))];
  const n = list.length;

  useEffect(() => {
    const el = ring.current; if (!el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf;
    const faces = [...el.children];
    const frame = () => {
      const s = st.current;
      if (!s.drag) { s.angle += s.hover || reduce ? 0 : s.vel; s.vel += (0.12 - s.vel) * 0.02; }
      el.style.transform = `translateZ(calc(var(--r) * -1)) rotateX(-9deg) rotateY(${s.angle}deg)`;
      faces.forEach((f, i) => {
        const a = ((((i * 360) / n + s.angle) % 360) + 360) % 360;
        const depth = (Math.cos((a * Math.PI) / 180) + 1) / 2;
        f.style.opacity = String(0.25 + depth * 0.75);
        f.style.filter = `brightness(${0.55 + depth * 0.5})`;
        f.style.zIndex = String(Math.round(depth * 100));
      });
      raf = requestAnimationFrame(frame);
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [n]);

  const down = (e) => { st.current.drag = { x: e.clientX, a: st.current.angle, t: performance.now() }; st.current.moved = 0; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const move = (e) => { const d = st.current.drag; if (!d) return; const dx = e.clientX - d.x; st.current.moved = Math.max(st.current.moved, Math.abs(dx)); st.current.angle = d.a + dx * 0.3; };
  const up = (e) => { const d = st.current.drag; if (!d) return; const dt = Math.max(16, performance.now() - d.t); st.current.vel = Math.max(-3, Math.min(3, ((e.clientX - d.x) * 0.3) / (dt / 16))); st.current.drag = null; };
  const spin = (dir) => { st.current.angle += dir * (360 / n); };

  return (
    <div className="orbit" style={{ "--n": n }} onPointerEnter={() => (st.current.hover = true)} onPointerLeave={() => (st.current.hover = false)}>
      <div className="orbit-stage" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className="orbit-ring" ref={ring}>
          {list.map((u, i) => (
            <div key={u.id} className={`orbit-card ${u.ghost ? "ghost" : ""}`} style={{ transform: `rotateY(${(i * 360) / n}deg) translateZ(var(--r))` }}
              role={u.ghost ? undefined : "button"} tabIndex={u.ghost ? -1 : 0} aria-label={u.ghost ? undefined : localized(u, lang, "title")}
              onClick={() => !u.ghost && st.current.moved < 6 && onOpen(u.id)} onKeyDown={(e) => !u.ghost && e.key === "Enter" && onOpen(u.id)}>
              {u.ghost ? <div className="orbit-ghost" /> : (
                <>
                  <div className="orbit-media">{u.coverArt ? <img src={u.coverArt} alt="" draggable="false" /> : u.screenshot ? <img src={u.screenshot} alt="" draggable="false" /> : <DashboardArt uc={u} hidden={u.customer?.hidden} />}</div>
                  <div className="orbit-info">
                    <span className="orbit-tag">{tx(u.verticals?.[0] || u.type || "")}</span>
                    <b>{localized(u, lang, "title")}</b>
                    <span className="orbit-meta">{u.customer?.name ? custName(u.customer) : tx(u.type || "")}{u.roi?.annual_value_usd ? <em>{money(u.roi.annual_value_usd)}</em> : null}</span>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="orbit-controls">
        <button className="btn btn-sm btn-icon" onClick={() => spin(lang === "ar" ? 1 : -1)} aria-label="Previous">‹</button>
        <span>{t("orbit_hint")}</span>
        <button className="btn btn-sm btn-icon" onClick={() => spin(lang === "ar" ? -1 : 1)} aria-label="Next">›</button>
      </div>
    </div>
  );
}
