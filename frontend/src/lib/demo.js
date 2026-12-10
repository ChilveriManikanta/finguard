// Offline demo engine: transparent heuristics that mimic the API's response shape. NOT the trained models.
// Used only when the FastAPI backend is unreachable; the UI labels everything as demo data.
import snapshot from "./snapshot.json";

const sigmoid = (z) => 1 / (1 + Math.exp(-z));
const FL = { type_transfer: "Type = TRANSFER", amount: "Amount", oldbalanceOrg: "Sender balance (before)", newbalanceOrig: "Sender balance (after)",
  oldbalanceDest: "Recipient balance (before)", newbalanceDest: "Recipient balance (after)", hour_of_day: "Hour of day",
  amount_to_balance_orig: "Amount ÷ sender balance", orig_balance_delta: "Sender balance change", dest_balance_delta: "Recipient balance change",
  orig_balance_error: "Sender ledger mismatch", dest_balance_error: "Recipient ledger mismatch" };
const CL = { utilization: "Credit utilisation", age: "Age", late_30_59: "Times 30–59 days late", debt_ratio: "Debt ratio", income: "Monthly income",
  open_lines: "Open credit lines", late_90: "Times 90+ days late", real_estate_loans: "Real-estate loans", late_60_89: "Times 60–89 days late", dependents: "Dependents" };
const TH = { fraud: snapshot.fraud.metrics.thresholds, credit: snapshot.credit.metrics.thresholds };
const rnd = (seed) => () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);

function packContribs(values, shap, labels, noiseSeed) {
  const r = rnd(noiseSeed);
  return Object.keys(values).map((f) => ({ feature: f, label: labels[f], value: values[f], shap: shap[f] || 0,
    lime: (shap[f] || 0) * (0.65 + r() * 0.6) + (r() - 0.5) * 0.15 })).sort((a, b) => Math.abs(b.shap) - Math.abs(a.shap));
}

export function scoreFraud(inp, blockOverride) {
  const o = +inp.oldbalanceOrg, n = +inp.newbalanceOrig, a = +inp.amount, od = +inp.oldbalanceDest, nd = +inp.newbalanceDest, h = +inp.hour_of_day;
  const ratio = Math.min(a / (o + 1), 1000), err = o - a - n, derr = od + a - nd, dd = nd - od;
  const values = { type_transfer: inp.type === "TRANSFER" ? 1 : 0, amount: a, oldbalanceOrg: o, newbalanceOrig: n, oldbalanceDest: od, newbalanceDest: nd,
    hour_of_day: h, amount_to_balance_orig: ratio, orig_balance_delta: n - o, dest_balance_delta: dd, orig_balance_error: err, dest_balance_error: derr };
  const shap = { type_transfer: inp.type === "TRANSFER" ? 0.5 : -0.1, amount: Math.log10(a + 1) > 5.3 ? 0.5 : -0.2,
    newbalanceOrig: n === 0 && o > 0 ? 1.0 : -0.2, oldbalanceDest: od === 0 ? 0.4 : -0.1, newbalanceDest: nd === 0 && a > 0 ? 0.6 : -0.2,
    hour_of_day: h <= 5 ? 0.5 : -0.1, amount_to_balance_orig: ratio >= 0.98 ? 2.2 : ratio > 0.5 ? 0.6 : -0.7,
    dest_balance_error: derr > 1 ? 0.8 : -0.4, orig_balance_error: Math.abs(err) > 1 ? 2.4 : -1.1, dest_balance_delta: dd <= 0 && a > 0 ? 0.8 : -0.3 };
  const base = -7.2, z = base + Object.values(shap).reduce((s, v) => s + v, 0), p = sigmoid(z);
  const block = blockOverride || TH.fraud.block, review = Math.min(TH.fraud.review, block * 0.5);
  const decision = p >= block ? "BLOCK" : p >= review ? "REVIEW" : "ALLOW";
  const contributions = packContribs(values, shap, FL, Math.round(a + h));
  const ups = contributions.filter((c) => c.shap > 0).slice(0, 3).map((c) => c.label.toLowerCase());
  return { kind: "fraud", probability: p, raw_probability: p, decision, risk_level: decision === "BLOCK" ? "High" : decision === "REVIEW" ? "Medium" : "Low",
    score: null, threshold: block, thresholds: { review, block, default_block: TH.fraud.block }, base_value: base, contributions, model_version: "demo",
    narrative: `${decision === "BLOCK" ? "Blocked" : decision === "REVIEW" ? "Needs review" : "Allowed"}: demo estimate of ${(p * 100).toFixed(1)}% fraud probability.` +
      (ups.length ? ` Main risk signals: ${ups.join(", ")}.` : " No feature pushed the score meaningfully upward."), features: Object.values(values) };
}

const CREDIT_TIER = (p) => (p < 0.05 ? "Low" : p < 0.12 ? "Moderate" : p < 0.25 ? "High" : "Very high");
const toScore = (p) => { p = Math.min(Math.max(p, 1e-4), 1 - 1e-4); return Math.round(Math.min(850, Math.max(300, 600 + (20 / Math.LN2) * (Math.log((1 - p) / p) - Math.log(50))))); };

export function scoreCredit(inp, withCf = true) {
  const v = { ...inp, income: inp.income ?? 5400, dependents: inp.dependents ?? 0 };
  const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
  const shap = { utilization: 2.4 * (Math.min(v.utilization, 1.5) - 0.3), late_90: 1.3 * Math.min(v.late_90, 3), late_60_89: 0.9 * Math.min(v.late_60_89, 3),
    late_30_59: 0.55 * Math.min(v.late_30_59, 4), debt_ratio: 0.7 * (Math.min(v.debt_ratio, 2) - 0.4),
    income: clamp(-0.55 * Math.log(Math.max(v.income, 500) / 5400), -1.2, 1.2), age: clamp((0.8 * (40 - v.age)) / 20, -0.9, 0.9),
    open_lines: 0.03 * (v.open_lines - 8), real_estate_loans: -0.05 * v.real_estate_loans, dependents: 0.08 * (v.dependents - 1) };
  const base = -3.4, p = sigmoid(base + Object.values(shap).reduce((s, x) => s + x, 0)), th = TH.credit;
  const decision = p >= th.decline ? "DECLINE" : p >= th.approve ? "REFER" : "APPROVE";
  const contributions = packContribs(v, shap, CL, Math.round(v.income + v.age));
  const reason_codes = contributions.filter((c) => c.shap > 0).slice(0, 4).map((c, i) => ({ rank: i + 1, feature: c.feature, label: c.label, text: c.label, impact: c.shap }));
  const out = { kind: "credit", probability: p, raw_probability: p, decision, risk_level: CREDIT_TIER(p), score: toScore(p), threshold: th.decline,
    thresholds: { approve: th.approve, decline: th.decline }, base_value: base, contributions, reason_codes, model_version: "demo",
    narrative: `Demo estimate: ${(p * 100).toFixed(1)}% probability of serious delinquency (score ${toScore(p)}) → ${decision}.` +
      (reason_codes.length ? ` Main risk factors: ${reason_codes.slice(0, 3).map((r) => r.label.toLowerCase()).join(", ")}.` : ""), features: Object.values(v) };
  if (withCf) out.counterfactuals = counterfactuals(v);
  return out;
}

function counterfactuals(v) {
  if (scoreCredit(v, false).probability < TH.credit.approve) return [];
  const cands = [];
  for (const u of [0.05, 0.1, 0.3, 0.5, 0.7]) if (u < v.utilization) cands.push([{ feature: "utilization", from: v.utilization, to: u }]);
  for (const d of [0.2, 0.35, 0.5]) if (d < v.debt_ratio) cands.push([{ feature: "debt_ratio", from: v.debt_ratio, to: d }]);
  for (const m of [1.25, 1.5, 2]) cands.push([{ feature: "income", from: v.income, to: Math.round(v.income * m) }]);
  const singles = [...cands];
  for (const a of singles) for (const b of singles) if (a[0].feature < b[0].feature) cands.push([a[0], b[0]]);
  const scored = cands.map((ch) => {
    const x = { ...v }; ch.forEach((c) => (x[c.feature] = c.to));
    const p = scoreCredit(x, false).probability;
    const effort = ch.reduce((s, c) => s + (c.feature === "income" ? (Math.abs(c.to - c.from) / Math.max(c.from, 1000)) * 0.6 : Math.abs(c.to - c.from)), 0);
    return { achieves_target: p < TH.credit.approve, new_probability: p, new_score: toScore(p), effort: +effort.toFixed(3),
      changes: ch.map((c) => ({ ...c, label: CL[c.feature] })) };
  });
  const ok = scored.filter((s) => s.achieves_target).sort((a, b) => a.effort - b.effort);
  return (ok.length ? ok : scored.sort((a, b) => a.new_probability - b.new_probability)).slice(0, 3);
}

export function explainDemo(entry) {
  const c = entry.contributions, ranks = (key) => c.map((x, i) => [i, Math.abs(x[key])]).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  const rs = ranks("shap"), rl = ranks("lime"), top = (r) => new Set(r.slice(0, 3));
  const inter = [...top(rs)].filter((i) => top(rl).has(i)).length;
  const curve = (order, damp) => { let p = entry.probability; return [p, ...order.slice(0, 5).map((i) => (p = Math.max(p - Math.abs(c[i].shap) * damp * p * 0.35, 0)))]; };
  return { kind: entry.kind, prediction_id: entry.id, decision: entry.decision, narrative: entry.narrative, base_value: entry.base_value, contributions: c,
    agreement: { spearman: 0.62, top_k_overlap: inter / 3, sign_agreement: 0.9 }, counterfactuals: entry.counterfactuals ?? null,
    fidelity: { k: [0, 1, 2, 3, 4, 5], shap: curve(rs, 1), lime: curve(rl, 0.8), random: curve(c.map((_, i) => i).reverse(), 0.25) },
    raw_probability: entry.probability, probability: entry.probability, cached: false, demo: true };
}

// ---- local history (localStorage) so the whole UI is usable offline
const KEY = "finguard_demo_history_v1";
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? null; } catch { return null; } };
const store = (rows) => { try { localStorage.setItem(KEY, JSON.stringify(rows.slice(0, 300))); } catch { /* quota */ } };

export function demoHistory() {
  let rows = load();
  if (!rows) {
    const mk = (i, kind, inp) => {
      const r = kind === "fraud" ? scoreFraud(inp) : scoreCredit(inp);
      return { ...r, id: 1000 + i, created_at: new Date(Date.now() - i * 3.1 * 3600e3).toISOString(), user: "demo", inputs: inp };
    };
    const F = [{ type: "CASH_OUT", amount: 2400, oldbalanceOrg: 18500, newbalanceOrig: 16100, oldbalanceDest: 41000, newbalanceDest: 43400, hour_of_day: 14 },
      { type: "TRANSFER", amount: 181000, oldbalanceOrg: 181000, newbalanceOrig: 0, oldbalanceDest: 0, newbalanceDest: 0, hour_of_day: 3 },
      { type: "TRANSFER", amount: 95064, oldbalanceOrg: 95064, newbalanceOrig: 95064, oldbalanceDest: 0, newbalanceDest: 0, hour_of_day: 2 },
      { type: "CASH_OUT", amount: 900, oldbalanceOrg: 5200, newbalanceOrig: 4300, oldbalanceDest: 1000, newbalanceDest: 1900, hour_of_day: 11 }];
    const C = [{ utilization: 0.08, age: 54, late_30_59: 0, debt_ratio: 0.18, income: 8200, open_lines: 9, late_90: 0, real_estate_loans: 1, late_60_89: 0, dependents: 1 },
      { utilization: 0.62, age: 38, late_30_59: 1, debt_ratio: 0.5, income: 4200, open_lines: 7, late_90: 0, real_estate_loans: 1, late_60_89: 0, dependents: 2 },
      { utilization: 1.05, age: 27, late_30_59: 2, debt_ratio: 0.9, income: 2600, open_lines: 11, late_90: 1, real_estate_loans: 0, late_60_89: 1, dependents: 3 }];
    rows = [...F.map((x, i) => mk(i * 2, "fraud", x)), ...C.map((x, i) => mk(i * 2 + 1, "credit", x))].sort((a, b) => b.created_at.localeCompare(a.created_at));
    store(rows);
  }
  return rows;
}
export function demoSave(res, inputs) {
  const rows = demoHistory(); const row = { ...res, id: Math.max(1000, ...rows.map((r) => r.id)) + 1, created_at: new Date().toISOString(), user: "demo", inputs };
  store([row, ...rows]); return row;
}
export function demoStats() {
  const rows = demoHistory(), flagged = ["BLOCK", "REVIEW", "DECLINE", "REFER"];
  const cr = rows.filter((r) => r.kind === "credit"); const trend = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 864e5).toISOString().slice(0, 10), r = rnd(i * 97 + 11);
    const fraud = Math.round(18 + r() * 14), credit = Math.round(9 + r() * 9);
    trend.push({ date: d, fraud, credit, flagged: Math.round(fraud * (0.08 + r() * 0.1) + credit * 0.15) });
  }
  const m = snapshot; const fx = m.fraud.metrics.models.xgboost.tuned, cx = m.credit.metrics.models.xgboost.tuned;
  return { total: rows.length, fraud: rows.filter((r) => r.kind === "fraud").length, credit: cr.length, flagged: rows.filter((r) => flagged.includes(r.decision)).length,
    avg_credit_score: cr.length ? Math.round(cr.reduce((s, r) => s + r.score, 0) / cr.length) : null, trend,
    model: { fraud_roc_auc: fx.roc_auc, fraud_pr_auc: fx.pr_auc, credit_roc_auc: cx.roc_auc, credit_ks: cx.ks }, demoTrend: true };
}
export const demoReport = (kind) => snapshot[kind];
