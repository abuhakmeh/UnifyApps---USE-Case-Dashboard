import { useEffect, useRef, useState } from "react";
import { useI18n } from "../i18n.js";
import NoShot from "./NoShot.jsx";
import { isLive } from "../lib/verify.js";
import { localized, useCustomerName } from "./common.jsx";
import { byOpens } from "../lib/core.js";

// The hero's "orbit": real use-case cards circling the core in 3D. Drag to spin, click to open.
export default function OrbitCarousel({ items, onOpen }) {
  const { t, tx, lang, money } = useI18n();
  const custName = useCustomerName();
  const ring = useRef(null);
  const st = useRef({ angle: 0, vel: 0.12, drag: null, moved: 0, hover: false });
  const ready = items.filter(isLive);
  // At most 7 cards on the ring: more than that cannot fit without cards cutting through each other.
  const cards = [...ready].sort(byOpens).slice(0, 7);
  const list = cards.length >= 5 ? cards : [...cards, ...Array.from({ length: Math.max(0, 5 - cards.length) }, (_, i) => ({ ghost: true, id: `g${i}` }))];
  const n = list.length;
  // Size the ring to the space it has: card width from the stage width, radius from the card width and
  // count so neighbouring cards never intersect (r = w/2 / tan(π/n) + gap).
  const stageRef = useRef(null);
  const [stageW, setStageW] = useState(600);
  useEffect(() => {
    const el = stageRef.current; if (!el) return;
    const ro = new ResizeObserver(([e]) => setStageW(Math.round(e.contentRect.width)));
    ro.observe(el); return () => ro.disconnect();
  }, []);
  const GAP = 22;
  const cw = Math.round(Math.max(120, Math.min(230, (stageW / 2 - GAP) / 1.18)));
  const r = Math.round(cw / 2 / Math.tan(Math.PI / n) + GAP);
  const ch = Math.round(cw * 0.625 + 96);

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
        const c = Math.cos((a * Math.PI) / 180);
        // Cards facing the viewer are fully opaque; cards turning away fade out completely (never see-through
        // over the front ones) and stop taking clicks.
        const o = Math.max(0, Math.min(1, (c - 0.17) / 0.33));
        f.style.opacity = String(o);
        f.style.visibility = o < 0.02 ? "hidden" : "visible";
        f.style.pointerEvents = o < 0.6 ? "none" : "auto";
        f.style.filter = `brightness(${0.8 + 0.2 * Math.max(0, c)})`;
      });
      raf = requestAnimationFrame(frame);
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [n, r]);

  const down = (e) => { st.current.drag = { x: e.clientX, a: st.current.angle, t: performance.now() }; st.current.moved = 0; e.currentTarget.setPointerCapture?.(e.pointerId); };
  const move = (e) => { const d = st.current.drag; if (!d) return; const dx = e.clientX - d.x; st.current.moved = Math.max(st.current.moved, Math.abs(dx)); st.current.angle = d.a + dx * 0.3; };
  const up = (e) => { const d = st.current.drag; if (!d) return; const dt = Math.max(16, performance.now() - d.t); st.current.vel = Math.max(-3, Math.min(3, ((e.clientX - d.x) * 0.3) / (dt / 16))); st.current.drag = null; };
  const spin = (dir) => { st.current.angle += dir * (360 / n); };

  return (
    <div className="orbit" style={{ "--n": n, "--cw": `${cw}px`, "--r": `${r}px`, "--ch": `${ch}px` }} onPointerEnter={() => (st.current.hover = true)} onPointerLeave={() => (st.current.hover = false)}>
      <div className="orbit-stage" ref={stageRef} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className="orbit-ring" ref={ring}>
          {list.map((u, i) => (
            <div key={u.id} className={`orbit-card ${u.ghost ? "ghost" : ""}`} style={{ transform: `rotateY(${(i * 360) / n}deg) translateZ(var(--r))` }}
              role={u.ghost ? undefined : "button"} tabIndex={u.ghost ? -1 : 0} aria-label={u.ghost ? undefined : localized(u, lang, "title")}
              onClick={() => !u.ghost && st.current.moved < 6 && onOpen(u.id)} onKeyDown={(e) => !u.ghost && e.key === "Enter" && onOpen(u.id)}>
              {u.ghost ? <div className="orbit-ghost" /> : (
                <>
                  <div className="orbit-media">{u.screenshot ? <img src={u.screenshot} alt="" draggable="false" /> : <NoShot />}</div>
                  <div className="orbit-info">
                    <span className="orbit-tag">{tx(u.verticals?.[0] || u.type || "")}</span>
                    <b>{localized(u, lang, "title")}</b>
                    <span className="orbit-meta"><span>{u.customer?.name ? custName(u.customer) : tx(u.type || "")}</span>{u.roi?.annual_value_usd ? <em>{money(u.roi.annual_value_usd)}</em> : null}</span>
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
