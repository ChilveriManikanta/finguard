import { useEffect, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { featureValue, signed } from "../lib/format";

const read = () => { const s = getComputedStyle(document.documentElement); const g = (n) => s.getPropertyValue(n).trim();
  return { ok: g("--ok"), bad: g("--bad"), accent: g("--accent"), lime: g("--lime"), muted: g("--muted"), line: g("--line-2"), text: g("--text"), warn: g("--warn"), faint: g("--faint"), surface: g("--surface") }; };
export function useColors() {
  const [c, setC] = useState(read);
  useEffect(() => { const mo = new MutationObserver(() => setC(read())); mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] }); return () => mo.disconnect(); }, []);
  return c;
}
const tick = (c) => ({ fill: c.muted, fontSize: 12 });
const tip = (c) => ({ contentStyle: { background: c.surface, border: `1px solid ${c.line}`, borderRadius: 8, fontSize: 12.5, color: c.text }, labelStyle: { color: c.text, fontWeight: 600 } });

/** Semicircular risk gauge with review/block zones and a needle. p, review, block are probabilities (0-1). */
export function Gauge({ p, review, block }) {
  const c = useColors(); const cx = 120, cy = 118, r = 92;
  const pt = (t, rad = r) => [cx + rad * Math.cos(Math.PI * (1 - t)), cy - rad * Math.sin(Math.PI * (1 - t))];
  const arc = (a, b, col) => { const [x1, y1] = pt(a), [x2, y2] = pt(b); return <path d={`M${x1} ${y1} A${r} ${r} 0 0 1 ${x2} ${y2}`} stroke={col} strokeWidth="16" fill="none" />; };
  const t = Math.min(Math.max(p, 0), 1), [nx, ny] = pt(t, r - 22);
  return (
    <svg className="gauge" viewBox="0 0 240 172" width="100%" style={{ maxWidth: 320 }} role="img" aria-label={`Fraud probability ${(p * 100).toFixed(1)} percent`}>
      {arc(0, review, c.ok)}{arc(review, block, c.warn)}{arc(block, 1, c.bad)}
      {[review, block].map((v) => { const [x1, y1] = pt(v, r - 12), [x2, y2] = pt(v, r + 12); return <line key={v} x1={x1} y1={y1} x2={x2} y2={y2} stroke={c.text} strokeWidth="2" />; })}
      <line x1={cx} y1={cy} x2={nx} y2={ny} stroke={c.text} strokeWidth="3" strokeLinecap="round" /><circle cx={cx} cy={cy} r="6" fill={c.text} />
      <text x={cx} y={cy + 36} textAnchor="middle" fontSize="26" fontWeight="600" fill={c.text}>{p < 0.001 ? "<0.1" : p > 0.999 ? ">99.9" : (p * 100).toFixed(1)}%</text>
      <text x="22" y="138" fontSize="11" fill={c.muted} textAnchor="middle">0%</text><text x="218" y="138" fontSize="11" fill={c.muted} textAnchor="middle">100%</text>
    </svg>);
}

/** Horizontal contribution bars (SHAP or LIME). Red pushes risk up, green pushes it down. */
export function ContribBars({ items, field = "shap", top = 8, height }) {
  const c = useColors();
  const data = [...items].filter((x) => x[field] != null).sort((a, b) => Math.abs(b[field]) - Math.abs(a[field])).slice(0, top)
    .map((x) => ({ name: `${x.label} = ${featureValue(x.feature, x.value)}`, v: +x[field].toFixed(4) }));
  return (
    <ResponsiveContainer width="100%" height={height || data.length * 34 + 40}>
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 4 }}>
        <CartesianGrid horizontal={false} stroke={c.line} /><XAxis type="number" tick={tick(c)} tickFormatter={(v) => v.toFixed(1)} axisLine={false} />
        <YAxis type="category" dataKey="name" width={190} tick={{ ...tick(c), fill: c.text }} axisLine={false} tickLine={false} interval={0} />
        <ReferenceLine x={0} stroke={c.faint} /><Tooltip {...tip(c)} formatter={(v) => [signed(v, 3), field.toUpperCase()]} cursor={{ fill: c.line }} />
        <Bar dataKey="v" radius={3} barSize={18} isAnimationActive={false}>{data.map((d, i) => <Cell key={i} fill={d.v >= 0 ? c.bad : c.ok} />)}</Bar>
      </BarChart>
    </ResponsiveContainer>);
}

/** SHAP waterfall in log-odds: average case -> final case, one floating bar per feature. */
export function Waterfall({ base, items, top = 6 }) {
  const c = useColors();
  const s = [...items].sort((a, b) => Math.abs(b.shap) - Math.abs(a.shap));
  const head = s.slice(0, top), rest = s.slice(top).reduce((a, x) => a + x.shap, 0);
  const rows = [{ name: "Average case", range: [base - 0.04, base + 0.04], kind: "end" }]; let cur = base;
  for (const x of head) { rows.push({ name: `${x.label} = ${featureValue(x.feature, x.value)}`, range: [Math.min(cur, cur + x.shap), Math.max(cur, cur + x.shap)], d: x.shap, kind: x.shap >= 0 ? "up" : "down" }); cur += x.shap; }
  if (Math.abs(rest) > 0.005) { rows.push({ name: `${s.length - top} other features`, range: [Math.min(cur, cur + rest), Math.max(cur, cur + rest)], d: rest, kind: rest >= 0 ? "up" : "down" }); cur += rest; }
  rows.push({ name: "This case", range: [cur - 0.04, cur + 0.04], kind: "end" });
  const col = { up: c.bad, down: c.ok, end: c.accent };
  return (
    <ResponsiveContainer width="100%" height={rows.length * 32 + 44}>
      <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 24, top: 4, bottom: 16 }}>
        <CartesianGrid horizontal={false} stroke={c.line} /><XAxis type="number" tick={tick(c)} domain={["auto", "auto"]} tickFormatter={(v) => v.toFixed(0)} axisLine={false} label={{ value: "log-odds of risk", position: "insideBottom", offset: -10, fill: c.muted, fontSize: 12 }} />
        <YAxis type="category" dataKey="name" width={190} tick={{ ...tick(c), fill: c.text }} axisLine={false} tickLine={false} interval={0} />
        <Tooltip {...tip(c)} formatter={(v, n, p) => [p.payload.d != null ? signed(p.payload.d, 3) : v[0].toFixed(2), "contribution"]} cursor={{ fill: c.line }} />
        <Bar dataKey="range" barSize={18} radius={3} isAnimationActive={false}>{rows.map((r, i) => <Cell key={i} fill={col[r.kind]} />)}</Bar>
      </BarChart>
    </ResponsiveContainer>);
}

export function GlobalBars({ data, top = 10 }) {
  const c = useColors(); const rows = data.slice(0, top).map((d) => ({ name: d.label, v: +d.importance.toFixed(4) }));
  return (
    <ResponsiveContainer width="100%" height={rows.length * 32 + 30}>
      <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 20 }}>
        <CartesianGrid horizontal={false} stroke={c.line} /><XAxis type="number" tick={tick(c)} axisLine={false} />
        <YAxis type="category" dataKey="name" width={170} tick={{ ...tick(c), fill: c.text }} axisLine={false} tickLine={false} interval={0} />
        <Tooltip {...tip(c)} formatter={(v) => [v, "mean |SHAP|"]} cursor={{ fill: c.line }} /><Bar dataKey="v" fill={c.accent} radius={3} barSize={16} isAnimationActive={false} />
      </BarChart>
    </ResponsiveContainer>);
}

/** Probability after removing the top-k ranked features (ablation fidelity). */
export function FidelityChart({ k, shap, lime, random, height = 260 }) {
  const c = useColors(); const data = k.map((kk, i) => ({ k: kk, SHAP: shap[i], LIME: lime[i], "Random order": random[i] }));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ left: 0, right: 16, top: 8 }}>
        <CartesianGrid stroke={c.line} vertical={false} /><XAxis dataKey="k" tick={tick(c)} axisLine={false} label={{ value: "top-k features removed", position: "insideBottom", offset: -4, fill: c.muted, fontSize: 12 }} height={40} />
        <YAxis tick={tick(c)} axisLine={false} tickLine={false} domain={[0, "auto"]} tickFormatter={(v) => `${(v * 100).toFixed(0)}%`} width={44} /><Tooltip {...tip(c)} formatter={(v) => `${(v * 100).toFixed(1)}%`} />
        <Legend wrapperStyle={{ fontSize: 12.5 }} verticalAlign="top" height={28} />
        <Line type="monotone" dataKey="SHAP" stroke={c.accent} strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
        <Line type="monotone" dataKey="LIME" stroke={c.lime} strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
        <Line type="monotone" dataKey="Random order" stroke={c.faint} strokeDasharray="5 4" strokeWidth={2} dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>);
}

export function TrendChart({ data }) {
  const c = useColors(); const rows = data.map((d) => ({ ...d, day: d.date.slice(5) }));
  return (
    <ResponsiveContainer width="100%" height={260}>
      <ComposedChart data={rows} margin={{ left: 0, right: 8, top: 8 }}>
        <CartesianGrid stroke={c.line} vertical={false} /><XAxis dataKey="day" tick={tick(c)} axisLine={false} tickLine={false} /><YAxis tick={tick(c)} axisLine={false} tickLine={false} width={34} />
        <Tooltip {...tip(c)} cursor={{ fill: c.line }} /><Legend wrapperStyle={{ fontSize: 12.5 }} verticalAlign="top" height={28} />
        <Bar dataKey="fraud" name="Fraud checks" stackId="a" fill={c.accent} barSize={16} isAnimationActive={false} />
        <Bar dataKey="credit" name="Credit scores" stackId="a" fill={c.lime} radius={[3, 3, 0, 0]} barSize={16} isAnimationActive={false} />
        <Line dataKey="flagged" name="Flagged / referred" stroke={c.bad} strokeWidth={2.5} dot={{ r: 3 }} isAnimationActive={false} />
      </ComposedChart>
    </ResponsiveContainer>);
}

export function Curve({ points, xLabel, yLabel, height = 220 }) {
  const c = useColors();
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={points} margin={{ left: 0, right: 12, top: 8, bottom: 12 }}>
        <CartesianGrid stroke={c.line} /><XAxis dataKey="x" type="number" domain={[0, 1]} tick={tick(c)} height={40} label={{ value: xLabel, position: "insideBottom", offset: -4, fill: c.muted, fontSize: 12 }} />
        <YAxis domain={[0, 1]} tick={tick(c)} width={40} label={{ value: yLabel, angle: -90, position: "insideLeft", fill: c.muted, fontSize: 12 }} />
        <Tooltip {...tip(c)} formatter={(v) => v.toFixed(3)} /><Line dataKey="y" stroke={c.accent} strokeWidth={2.5} dot={false} isAnimationActive={false} />
      </LineChart>
    </ResponsiveContainer>);
}

export function ConfusionMatrix({ m }) {
  const f = (n) => n.toLocaleString();
  return (
    <div className="confusion" role="table" aria-label="Confusion matrix">
      <div className="h" /><div className="h">Predicted safe</div><div className="h">Predicted risky</div>
      <div className="h">Actually safe</div><div className="good"><b>{f(m.tn)}</b>true negatives</div><div className="badc"><b>{f(m.fp)}</b>false alarms</div>
      <div className="h">Actually risky</div><div className="badc"><b>{f(m.fn)}</b>missed</div><div className="good"><b>{f(m.tp)}</b>caught</div>
    </div>);
}
