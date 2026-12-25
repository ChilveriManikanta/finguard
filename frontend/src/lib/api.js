import { useSyncExternalStore } from "react";
import * as demo from "./demo";

const BASE = import.meta.env.VITE_API_URL || "/api";
let state = { mode: "checking", user: null, token: localStorage.getItem("fg_token"), needsLogin: false };
const subs = new Set();
const set = (patch) => { state = { ...state, ...patch }; subs.forEach((f) => f()); };
export const useApi = () => useSyncExternalStore((f) => (subs.add(f), () => subs.delete(f)), () => state);

class ApiError extends Error { constructor(status, msg, network = false) { super(msg); this.status = status; this.network = network; } }

async function http(path, { method = "GET", body, raw, timeout = 30000 } = {}) {
  const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeout);
  let res;
  try {
    res = await fetch(BASE + path, { method, signal: ctl.signal,
      headers: { ...(body ? { "Content-Type": "application/json" } : {}), ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined });
  } catch { throw new ApiError(0, "API unreachable", true); } finally { clearTimeout(t); }
  if (!res.ok) {
    let detail;
    try { detail = (await res.json()).detail; } catch { /* proxy error */ }
    const validation = Array.isArray(detail) ? detail[0] : null;
    const message = typeof detail === "string" ? detail : detail?.message || validation?.msg || res.statusText;
    const error = new ApiError(res.status, message, res.status >= 502 && res.status <= 504);
    error.field = detail?.field || validation?.loc?.at(-1);
    throw error;
  }
  return raw ? res : res.json();
}

// Never swap trained predictions for demo heuristics on a failed request.
export async function quickScore(kind, values, save = false) {
  try {
    return await http("/quick/" + kind, { method: "POST", body: { ...values, save } });
  } catch (e) {
    if (e.status === 401) logout();
    if (e.network) throw new Error("The model service is unavailable. Check the API or open the local launcher.");
    throw e;
  }
}

async function call(path, opts, fallback) {
  if (state.mode === "demo") return fallback();
  try { return await http(path, opts); }
  catch (e) {
    if (e.status === 401) { logout(); throw e; }
    if (e.network) throw new Error("Connection lost. Check the API and try again.");
    throw e;
  }
}

export async function init() {
  try {
    const h = await http("/health", { timeout: 3000 });
    if (!state.token) return set({ mode: "live", needsLogin: true, health: h });
    try { const user = await http("/auth/me"); set({ mode: "live", user, needsLogin: false, health: h }); }
    catch { localStorage.removeItem("fg_token"); set({ mode: "live", token: null, needsLogin: true, health: h }); }
  } catch { set({ mode: "demo", needsLogin: false }); }
}
export async function login(username, password) {
  const r = await http("/auth/login", { method: "POST", body: { username, password } });
  localStorage.setItem("fg_token", r.access_token); set({ token: r.access_token, user: r.user, needsLogin: false });
}
export function logout() { localStorage.removeItem("fg_token"); set({ token: null, user: null, needsLogin: state.mode === "live" }); }
export const retryConnection = () => { set({ mode: "checking" }); return init(); };

const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== "" && v != null)).toString();

export const api = {
  fraud: (inputs, { threshold, save = true } = {}) => call("/predict/fraud", { method: "POST", body: { ...inputs, threshold, save } }, () => {
    const r = demo.scoreFraud(inputs, threshold); return save ? demo.demoSave(r, inputs) : r;
  }),
  credit: (inputs, { save = true, cf = true } = {}) => call("/predict/credit", { method: "POST", body: { ...inputs, save, with_counterfactuals: cf } }, () => {
    const r = demo.scoreCredit(inputs, cf); return save ? demo.demoSave(r, inputs) : r;
  }),
  explain: (body) => call("/explanation", { method: "POST", body }, () => {
    const e = body.prediction_id ? demo.demoHistory().find((r) => r.id === body.prediction_id) : (body.kind === "fraud" ? demo.scoreFraud(body.inputs) : demo.scoreCredit(body.inputs));
    if (!e) throw new ApiError(404, "Prediction not found"); return demo.explainDemo(e);
  }),
  history: (p = {}) => call(`/history?${qs(p)}`, {}, () => {
    let rows = demo.demoHistory();
    if (p.kind) rows = rows.filter((r) => r.kind === p.kind);
    if (p.decision) rows = rows.filter((r) => r.decision === p.decision);
    if (p.q) { const q = p.q.toLowerCase(); rows = rows.filter((r) => `${r.id} ${r.decision} ${r.risk_level} ${JSON.stringify(r.inputs)}`.toLowerCase().includes(q)); }
    return { total: rows.length, items: rows.slice(p.offset || 0, (p.offset || 0) + (p.limit || 50)) };
  }),
  historyDetail: (id) => call(`/history/${id}`, {}, () => {
    const r = demo.demoHistory().find((x) => x.id === id);
    return { ...r, explanations: { shap: { contributions: r.contributions, narrative: r.narrative, reason_codes: r.reason_codes, base_value: r.base_value } },
      audit: [{ ts: r.created_at, user: "demo", action: `predict_${r.kind}`, detail: { decision: r.decision } }] };
  }),
  stats: () => call("/history/stats", {}, demo.demoStats),
  report: (kind) => call(`/models/${kind}`, {}, () => demo.demoReport(kind)),
  audit: (limit = 100) => call(`/audit?limit=${limit}`, {}, () => demo.demoHistory().slice(0, limit).map((r) => ({ id: r.id, ts: r.created_at, user: "demo", action: `predict_${r.kind}`, entity: "prediction", entity_id: r.id, detail: { decision: r.decision } }))),
  exportCsv: async (p = {}) => {
    if (state.mode === "demo") {
      const rows = (await api.history({ ...p, limit: 500 })).items;
      const keys = [...new Set(rows.flatMap((r) => Object.keys(r.inputs)))];
      const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const lines = [["id", "created_at", "kind", "decision", "risk_level", "probability", "score", ...keys].join(","),
        ...rows.map((r) => [r.id, r.created_at, r.kind, r.decision, r.risk_level, r.probability.toFixed(6), r.score ?? "", ...keys.map((k) => r.inputs[k] ?? "")].map(esc).join(","))];
      return new Blob([lines.join("\n")], { type: "text/csv" });
    }
    return (await http(`/history/export.csv?${qs(p)}`, { raw: true })).blob();
  },
};
