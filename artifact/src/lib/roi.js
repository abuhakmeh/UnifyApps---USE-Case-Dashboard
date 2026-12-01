// One transparent ROI model, used by the ROI agent's estimate and by the customer ROI case.
export const ROI_FIELDS = [
  { key: "volume", unit: "per year", min: 0 },
  { key: "minutes_before", unit: "min", min: 0 },
  { key: "minutes_after", unit: "min", min: 0 },
  { key: "hourly_cost", unit: "USD/h", min: 0 },
  { key: "adoption_pct", unit: "%", min: 0, max: 100 },
  { key: "error_rate_pct", unit: "%", min: 0, max: 100 },
  { key: "error_reduction_pct", unit: "%", min: 0, max: 100 },
  { key: "cost_per_error", unit: "USD", min: 0 },
  { key: "other_benefit", unit: "USD/yr", min: 0 },
  { key: "implementation_cost", unit: "USD", min: 0 },
  { key: "running_cost", unit: "USD/yr", min: 0 },
];
const n = (v) => (Number.isFinite(+v) && +v > 0 ? +v : 0);
const pct = (v) => Math.min(100, n(v)) / 100;

export function computeRoi(i) {
  const handledByAi = n(i.volume) * pct(i.adoption_pct);
  const minutesSaved = Math.max(0, n(i.minutes_before) - n(i.minutes_after));
  const hours = (handledByAi * minutesSaved) / 60;
  const labour = hours * n(i.hourly_cost);
  const errors = handledByAi * pct(i.error_rate_pct) * pct(i.error_reduction_pct) * n(i.cost_per_error);
  const benefit = labour + errors + n(i.other_benefit);
  const net = benefit - n(i.running_cost);
  const payback = net > 0 ? n(i.implementation_cost) / (net / 12) : null;
  const threeYearCost = n(i.implementation_cost) + 3 * n(i.running_cost);
  const roi3 = threeYearCost > 0 ? ((3 * benefit - threeYearCost) / threeYearCost) * 100 : null;
  const efficiency = n(i.minutes_before) ? (minutesSaved / n(i.minutes_before)) * 100 : 0;
  return { hours: Math.round(hours), labour: Math.round(labour), errors: Math.round(errors), benefit: Math.round(benefit), net: Math.round(net), payback, roi3, efficiency: Math.round(efficiency) };
}

export function cleanInputs(r = {}) {
  const out = {};
  for (const f of ROI_FIELDS) { let v = Number(r[f.key]); if (!Number.isFinite(v) || v < 0) v = 0; if (f.max) v = Math.min(f.max, v); out[f.key] = v; }
  return out;
}
