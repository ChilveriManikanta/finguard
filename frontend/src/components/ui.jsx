import { useEffect, useState } from "react";
import { TONE } from "../lib/format";

const PATHS = {
  dash: "M3 12l9-8 9 8M5 10v10h5v-6h4v6h5V10", fraud: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z M12 8v5 M12 16v.5",
  credit: "M3 7h18v10H3z M3 11h18 M7 15h3", explain: "M12 3a6 6 0 0 0-3.5 10.9V17h7v-3.1A6 6 0 0 0 12 3z M9.5 20h5",
  history: "M4 5v5h5 M5.5 15a8 8 0 1 0 1-7L4 10 M12 8v5l3 2", sun: "M12 3v2 M12 19v2 M3 12h2 M19 12h2 M5.6 5.6L7 7 M17 17l1.4 1.4 M5.6 18.4L7 17 M17 7l1.4-1.4 M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
  moon: "M20 14A8 8 0 1 1 10 4a6.5 6.5 0 0 0 10 10z", download: "M12 4v11 M7 11l5 5 5-5 M5 20h14", close: "M6 6l12 12 M18 6L6 18", search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M20 20l-4-4",
  save: "M5 4h11l3 3v13H5z M8 4v5h7 M8 20v-6h8v6", arrow: "M5 12h14 M13 6l6 6-6 6", logout: "M10 4H5v16h5 M15 8l4 4-4 4 M19 12H9",
};
export const Icon = ({ n, size = 18 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[n]} /></svg>
);

export const Badge = ({ value, large }) => <span className={`badge ${TONE[value] || "neutral"} ${large ? "lg" : ""}`}>{value}</span>;
export const Card = ({ title, action, children, pad = true, className = "" }) => (
  <section className={`card ${className}`}>
    {(title || action) && <div className="card-h"><h2>{title}</h2>{action}</div>}
    {pad ? <div className="card-b">{children}</div> : children}
  </section>
);
export const Kpi = ({ label, value, sub, loading }) => (
  <div className="card kpi"><div className="l">{label}</div>
    {loading ? <div className="skeleton" style={{ height: 32, marginTop: 6 }} /> : <div className="v">{value}</div>}
    {sub && <div className="s">{sub}</div>}</div>
);
export const Field = ({ label, hint, children }) => (<div className="field"><label>{label}</label>{children}{hint && <span className="hint">{hint}</span>}</div>);
export const Empty = ({ title, children }) => (<div className="empty"><b style={{ color: "var(--text)" }}>{title}</b><div>{children}</div></div>);
export const Skeleton = ({ h = 220 }) => <div className="skeleton" style={{ height: h }} />;
export const Tabs = ({ tabs, value, onChange }) => (
  <div className="tabs" role="tablist">{tabs.map(([k, l]) => <button key={k} role="tab" className="tab" aria-selected={value === k} onClick={() => onChange(k)}>{l}</button>)}</div>
);
export const Seg = ({ options, value, onChange }) => (
  <div className="seg">{options.map(([k, l]) => <button key={k} aria-pressed={value === k} onClick={() => onChange(k)}>{l}</button>)}</div>
);

export function Drawer({ title, onClose, children }) {
  useEffect(() => { const h = (e) => e.key === "Escape" && onClose(); window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h); }, [onClose]);
  return (<><div className="scrim" onClick={onClose} /><aside className="drawer" role="dialog" aria-label={title}>
    <div className="drawer-h"><h2>{title}</h2><button className="btn ghost sm" onClick={onClose} aria-label="Close"><Icon n="close" /></button></div>
    <div className="drawer-b">{children}</div></aside></>);
}

let pushToast = () => {};
export const toast = (m) => pushToast(m);
export function Toaster() {
  const [m, setM] = useState(null);
  useEffect(() => { pushToast = (x) => { setM(x); setTimeout(() => setM(null), 2600); }; }, []);
  return m ? <div className="toast" role="status">{m}</div> : null;
}

export function useAsync(fn, deps) {
  const [s, set] = useState({ loading: true, data: null, error: null });
  useEffect(() => {
    let live = true; set((x) => ({ ...x, loading: true, error: null }));
    fn().then((data) => live && set({ loading: false, data, error: null })).catch((error) => live && set({ loading: false, data: null, error }));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return s;
}
