// Small SVG chart kit: line/area with crosshair tooltip, bars (incl. diverging), donut, gauge,
// horizontal bars and sparklines. Thin marks, recessive grid, one y-axis, hover on every mark.
export const SERIES = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)", "var(--s5)", "var(--s6)", "var(--s7)", "var(--s8)"];
const NS = "http://www.w3.org/2000/svg";

let tipEl;
function tip() { return (tipEl ||= Object.assign(document.body.appendChild(document.createElement("div")), { className: "tip hidden" })); }
export function showTip(html, e) {
  const t = tip();
  t.innerHTML = html;
  t.classList.remove("hidden");
  const w = t.offsetWidth, h = t.offsetHeight;
  let x = e.clientX + 14, y = e.clientY + 14;
  if (x + w > innerWidth - 8) x = e.clientX - w - 14;
  if (y + h > innerHeight - 8) y = e.clientY - h - 14;
  t.style.left = `${x}px`; t.style.top = `${y}px`;
}
export function hideTip() { tip().classList.add("hidden"); }
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function niceTicks(min, max, n = 4) {
  if (min === max) { max = min + 1; }
  const span = max - min, step0 = span / n, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= n) || 10 * mag;
  const lo = Math.floor(min / step) * step, hi = Math.ceil(max / step) * step;
  const out = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(+v.toFixed(10));
  return out;
}

/** Line / area chart. series: [{name, values:[n], color?, dashed?}], labels: [str] */
export function lineChart(el, { series, labels, height = 220, area = false, yFormat = (v) => v, xEvery, zeroLine = false, tipFormat }) {
  const W = Math.max(280, el.clientWidth || 600), H = height, P = { l: 52, r: 12, t: 10, b: 26 };
  const all = series.flatMap((s) => s.values).filter((v) => v != null);
  let min = Math.min(...all), max = Math.max(...all);
  if (area || zeroLine) min = Math.min(0, min);
  const pad = (max - min) * 0.08; if (!area) min -= pad; max += pad;
  const ticks = niceTicks(min, max);
  const y0 = ticks[0], y1 = ticks.at(-1);
  const n = labels.length;
  const x = (i) => P.l + (i * (W - P.l - P.r)) / Math.max(1, n - 1);
  const y = (v) => P.t + (1 - (v - y0) / (y1 - y0)) * (H - P.t - P.b);
  const every = xEvery || Math.ceil(n / Math.max(2, Math.floor((W - 60) / 80)));
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
  s += `<defs>${series.map((ser, k) => `<linearGradient id="g${el.id || "c"}${k}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${ser.color || SERIES[k]}" stop-opacity="0.35"/><stop offset="1" stop-color="${ser.color || SERIES[k]}" stop-opacity="0.02"/></linearGradient>`).join("")}</defs>`;
  for (const t of ticks) s += `<line x1="${P.l}" x2="${W - P.r}" y1="${y(t)}" y2="${y(t)}" stroke="var(--grid)" stroke-width="1"/><text x="${P.l - 8}" y="${y(t) + 4}" text-anchor="end">${esc(yFormat(t))}</text>`;
  if (zeroLine && y0 < 0) s += `<line x1="${P.l}" x2="${W - P.r}" y1="${y(0)}" y2="${y(0)}" stroke="var(--line-2)" stroke-width="1.5"/>`;
  labels.forEach((l, i) => { if (i % every === 0 || i === n - 1) s += `<text x="${x(i)}" y="${H - 6}" text-anchor="${i === 0 ? "start" : i === n - 1 ? "end" : "middle"}">${esc(l)}</text>`; });
  series.forEach((ser, k) => {
    const c = ser.color || SERIES[k];
    const pts = ser.values.map((v, i) => (v == null ? null : [x(i), y(v)])).filter(Boolean);
    const d = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
    if (area) s += `<path d="${d}L${pts.at(-1)[0]},${y(Math.max(y0, 0))}L${pts[0][0]},${y(Math.max(y0, 0))}Z" fill="url(#g${el.id || "c"}${k})"/>`;
    s += `<path d="${d}" fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" ${ser.dashed ? 'stroke-dasharray="5 4"' : ""}/>`;
    const last = pts.at(-1);
    if (last) s += `<circle cx="${last[0]}" cy="${last[1]}" r="4" fill="${c}" stroke="var(--panel)" stroke-width="2"/>`;
  });
  s += `<line class="xh" x1="0" x2="0" y1="${P.t}" y2="${H - P.b}" stroke="var(--muted)" stroke-width="1" stroke-dasharray="3 3" opacity="0"/>`;
  s += series.map((ser, k) => `<circle class="hd${k}" r="5" fill="${ser.color || SERIES[k]}" stroke="var(--panel)" stroke-width="2" opacity="0"/>`).join("");
  s += `<rect x="${P.l}" y="${P.t}" width="${W - P.l - P.r}" height="${H - P.t - P.b}" fill="transparent" class="hit"/></svg>`;
  el.innerHTML = s;
  const svg = el.querySelector("svg"), hit = svg.querySelector(".hit"), xh = svg.querySelector(".xh");
  const fmt = tipFormat || yFormat;
  hit.addEventListener("mousemove", (e) => {
    const r = svg.getBoundingClientRect();
    const mx = ((e.clientX - r.left) / r.width) * W;
    const i = Math.max(0, Math.min(n - 1, Math.round(((mx - P.l) / (W - P.l - P.r)) * (n - 1))));
    xh.setAttribute("x1", x(i)); xh.setAttribute("x2", x(i)); xh.setAttribute("opacity", 1);
    series.forEach((ser, k) => { const c = svg.querySelector(`.hd${k}`); const v = ser.values[i]; if (v == null) return c.setAttribute("opacity", 0); c.setAttribute("cx", x(i)); c.setAttribute("cy", y(v)); c.setAttribute("opacity", 1); });
    showTip(`<div class="h">${esc(labels[i])}</div>` + series.map((ser, k) => `<div class="l"><span><i style="background:${ser.color || SERIES[k]}"></i>${esc(ser.name)}</span><b class="num">${esc(fmt(ser.values[i]))}</b></div>`).join(""), e);
  });
  hit.addEventListener("mouseleave", () => { hideTip(); xh.setAttribute("opacity", 0); series.forEach((_, k) => svg.querySelector(`.hd${k}`).setAttribute("opacity", 0)); });
}

/** Vertical bars; negative values use negColor (diverging). */
export function barChart(el, { labels, values, color = "var(--s1)", negColor = "var(--s8)", height = 220, yFormat = (v) => v, xEvery, name = "Value", tipLabels }) {
  const W = Math.max(280, el.clientWidth || 600), H = height, P = { l: 52, r: 10, t: 10, b: 26 };
  const min = Math.min(0, ...values), max = Math.max(0, ...values);
  const ticks = niceTicks(min, max);
  const y0 = ticks[0], y1 = ticks.at(-1);
  const y = (v) => P.t + (1 - (v - y0) / (y1 - y0)) * (H - P.t - P.b);
  const n = values.length, band = (W - P.l - P.r) / n, gap = Math.max(2, Math.min(8, band * 0.25)), bw = Math.max(2, band - gap);
  const every = xEvery || Math.ceil(n / Math.max(2, Math.floor((W - 60) / 70)));
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img">`;
  for (const t of ticks) s += `<line x1="${P.l}" x2="${W - P.r}" y1="${y(t)}" y2="${y(t)}" stroke="var(--grid)"/><text x="${P.l - 8}" y="${y(t) + 4}" text-anchor="end">${esc(yFormat(t))}</text>`;
  values.forEach((v, i) => {
    const bx = P.l + i * band + gap / 2, top = y(Math.max(0, v)), bot = y(Math.min(0, v)), h = Math.max(1, bot - top), r = Math.min(4, bw / 2, h);
    const c = v < 0 ? negColor : color;
    // rounded data-end, square at the baseline
    const d = v >= 0
      ? `M${bx},${bot}V${top + r}Q${bx},${top} ${bx + r},${top}H${bx + bw - r}Q${bx + bw},${top} ${bx + bw},${top + r}V${bot}Z`
      : `M${bx},${top}V${bot - r}Q${bx},${bot} ${bx + r},${bot}H${bx + bw - r}Q${bx + bw},${bot} ${bx + bw},${bot - r}V${top}Z`;
    s += `<path d="${d}" fill="${c}" data-i="${i}" class="bar"/><rect x="${P.l + i * band}" y="${P.t}" width="${band}" height="${H - P.t - P.b}" fill="transparent" data-i="${i}" class="bhit"/>`;
    if (i % every === 0 || i === n - 1) s += `<text x="${bx + bw / 2}" y="${H - 6}" text-anchor="middle">${esc(labels[i])}</text>`;
  });
  if (y0 < 0) s += `<line x1="${P.l}" x2="${W - P.r}" y1="${y(0)}" y2="${y(0)}" stroke="var(--line-2)" stroke-width="1.5"/>`;
  el.innerHTML = s + "</svg>";
  el.querySelectorAll(".bhit").forEach((h) => {
    const i = +h.dataset.i, bar = el.querySelector(`.bar[data-i="${i}"]`);
    h.addEventListener("mousemove", (e) => { bar.setAttribute("opacity", 0.75); showTip(`<div class="h">${esc((tipLabels || labels)[i])}</div><div class="l"><span><i style="background:${values[i] < 0 ? negColor : color}"></i>${esc(name)}</span><b class="num">${esc(yFormat(values[i]))}</b></div>`, e); });
    h.addEventListener("mouseleave", () => { bar.setAttribute("opacity", 1); hideTip(); });
  });
}

/** Donut. items: [{label, value, color?}] */
export function donut(el, { items, size = 190, thickness = 22, center = "", sub = "", format = (v) => v }) {
  const total = items.reduce((s, x) => s + x.value, 0) || 1;
  const R = size / 2 - 4, r = R - thickness, cx = size / 2, cy = size / 2;
  let a0 = -Math.PI / 2, s = `<svg viewBox="0 0 ${size} ${size}" style="max-width:${size}px" role="img">`;
  const gapA = items.length > 1 ? 0.025 : 0;
  items.forEach((it, k) => {
    const a = (it.value / total) * Math.PI * 2;
    const a1 = a0 + Math.max(0.001, a - gapA);
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const p = (ang, rad) => `${(cx + rad * Math.cos(ang)).toFixed(2)},${(cy + rad * Math.sin(ang)).toFixed(2)}`;
    s += `<path class="seg" data-k="${k}" d="M${p(a0, R)}A${R},${R} 0 ${large} 1 ${p(a1, R)}L${p(a1, r)}A${r},${r} 0 ${large} 0 ${p(a0, r)}Z" fill="${it.color || SERIES[k]}"/>`;
    a0 += a;
  });
  el.innerHTML = `<div class="gauge-wrap">${s}</svg><div class="gauge-center"><div><b style="font-size:${size > 170 ? 22 : 17}px">${esc(center)}</b><span>${esc(sub)}</span></div></div></div>`;
  el.querySelectorAll(".seg").forEach((p) => {
    const it = items[+p.dataset.k];
    p.addEventListener("mousemove", (e) => { p.setAttribute("opacity", 0.8); showTip(`<div class="l"><span><i style="background:${it.color || SERIES[+p.dataset.k]}"></i>${esc(it.label)}</span><b class="num">${esc(format(it.value))}</b></div>`, e); });
    p.addEventListener("mouseleave", () => { p.setAttribute("opacity", 1); hideTip(); });
  });
}

/** Radial gauge 0-100 (or 0-max). */
export function gauge(el, { value, max = 100, label = "", size = 180, color = "var(--accent-2)", text }) {
  const R = size / 2 - 10, c = 2 * Math.PI * R, f = Math.max(0, Math.min(1, value / max));
  el.innerHTML = `<div class="gauge-wrap"><svg viewBox="0 0 ${size} ${size}" style="max-width:${size}px" role="img" aria-label="${esc(label)} ${value}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${R}" fill="none" stroke="var(--grid)" stroke-width="12"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${R}" fill="none" stroke="${color}" stroke-width="12" stroke-linecap="round" stroke-dasharray="${(c * f).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})" style="filter:drop-shadow(0 0 8px ${color})"/>
  </svg><div class="gauge-center"><div><b>${esc(text ?? value)}</b><span>${esc(label)}</span></div></div></div>`;
}

/** Horizontal bars as HTML rows (labels stay crisp). */
export function hbars(el, { items, color = "var(--s1)", format = (v) => v, max, stacked = false }) {
  const m = max ?? Math.max(...items.map((i) => i.value), 1);
  el.innerHTML = items.map((it) => `<div class="hbar${stacked ? " stacked" : ""}" title="${esc(it.label)}: ${esc(format(it.value))}"><span class="muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(it.label)}</span><div class="track"><div class="fill" style="width:${(100 * Math.max(0, it.value)) / m}%;background:${it.color || color}"></div></div><span class="v">${esc(format(it.value))}</span></div>`).join("");
}

export function sparkline(values, { color = "var(--s1)", w = 96, h = 34 } = {}) {
  if (!values?.length) return "";
  const min = Math.min(...values), max = Math.max(...values), span = max - min || 1;
  const pts = values.map((v, i) => `${((i * w) / (values.length - 1)).toFixed(1)},${(h - 3 - ((v - min) / span) * (h - 6)).toFixed(1)}`).join(" ");
  return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
}

export function legend(items) {
  return `<div class="legend">${items.map((it, k) => `<span><i style="background:${it.color || SERIES[k]}"></i>${esc(it.label)}</span>`).join("")}</div>`;
}
