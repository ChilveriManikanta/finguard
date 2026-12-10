export const nf = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
export const money = (v) => (v == null || Number.isNaN(+v) ? "—" : nf.format(+v));
export const pct = (v, d = 1) => (v == null ? "—" : `${(v * 100).toFixed(d)}%`);
export const pctSmart = (v) => (v == null ? "—" : v < 0.001 ? "<0.1%" : v > 0.999 ? ">99.9%" : pct(v, v < 0.1 ? 2 : 1));
export const num = (v, d = 3) => (v == null ? "—" : (+v).toFixed(d));
export const signed = (v, d = 2) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(d);
export const when = (iso) => {
  const d = new Date(iso);
  return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
};
export const featureValue = (f, v) => {
  if (v == null) return "—";
  if (f === "utilization") return pct(v, 0);
  if (f === "debt_ratio" || f === "amount_to_balance_orig") return (+v).toFixed(2);
  if (f === "hour_of_day") return `${String(Math.round(v)).padStart(2, "0")}:00`;
  if (f === "type_transfer") return v >= 0.5 ? "Yes" : "No";
  return nf.format(+v);
};
export const TONE = { ALLOW: "ok", APPROVE: "ok", REVIEW: "warn", REFER: "warn", BLOCK: "bad", DECLINE: "bad",
  Low: "ok", Moderate: "warn", Medium: "warn", High: "bad", "Very high": "bad" };
export const downloadBlob = (blob, name) => {
  const url = URL.createObjectURL(blob); const a = document.createElement("a");
  a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};
