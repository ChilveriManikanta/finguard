import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import { FRAUD_PRESETS } from "../lib/presets";
import { money, pctSmart } from "../lib/format";
import { Badge, Card, Field, Icon, toast } from "../components/ui";
import { Gauge } from "../components/charts";
import ExplanationPanel from "../components/ExplanationPanel";

const NUM = ["amount", "oldbalanceOrg", "newbalanceOrig", "oldbalanceDest", "newbalanceDest", "hour_of_day"];
const toPayload = (f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, NUM.includes(k) ? Number(v) : v]));

export default function Fraud({ nav }) {
  const [form, setForm] = useState(() => ({ ...FRAUD_PRESETS[1].values }));
  const [preset, setPreset] = useState("suspicious");
  const [res, setRes] = useState(null), [expl, setExpl] = useState(null), [busy, setBusy] = useState(false), [loadingExpl, setLE] = useState(false), [err, setErr] = useState("");
  const [thr, setThr] = useState(null);
  const set = (k) => (e) => { setForm({ ...form, [k]: e.target.value }); setPreset(""); setRes(null); setExpl(null); setErr(""); };

  const derived = useMemo(() => {
    const p = toPayload(form), ratio = p.amount / (p.oldbalanceOrg + 1), err1 = p.oldbalanceOrg - p.amount - p.newbalanceOrig, err2 = p.oldbalanceDest + p.amount - p.newbalanceDest;
    return { ratio, err1, err2 };
  }, [form]);

  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr(""); setExpl(null);
    try {
      const r = await api.fraud(toPayload(form)); setRes(r); setThr(r.thresholds.block);
      setBusy(false); setLE(true);
      api.explain({ prediction_id: r.id }).then(setExpl).catch(() => {}).finally(() => setLE(false));
      toast(`Saved to history as #${r.id}`);
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  }
  // threshold slider re-labels the decision locally; the saved record keeps the threshold used at submission
  const live = useMemo(() => {
    if (!res) return null; const block = thr ?? res.threshold, review = Math.min(res.thresholds.review, block * 0.5);
    const decision = res.probability >= block ? "BLOCK" : res.probability >= review ? "REVIEW" : "ALLOW";
    return { block, review, decision };
  }, [res, thr]);
  useEffect(() => { document.title = "Fraud detection · FinGuard"; }, []);

  return (
    <div className="page">
      <div className="page-h"><h1>Detailed fraud check</h1><p>Enter the recorded balances before and after the transaction. This detailed check saves its result to history.</p></div>
      <div className="split">
        <Card title="Transaction">
          <form className="stack" onSubmit={submit}><fieldset disabled={busy || loadingExpl} className="stack" style={{padding:0,margin:0,border:0,minWidth:0}}>
            <div className="chips" role="group" aria-label="Quick-fill presets">
              {FRAUD_PRESETS.map((p) => (
                <button type="button" key={p.id} className="chip" style={preset === p.id ? { borderColor: "var(--accent)", background: "var(--accent-soft)" } : null}
                  onClick={() => { setForm({ ...p.values }); setPreset(p.id); setRes(null); setExpl(null); setErr(''); }}><b>{p.label}</b><span>{p.hint}</span></button>))}
            </div>
            <div className="form-grid">
              <Field label="Type"><select value={form.type} onChange={set("type")}><option>TRANSFER</option><option>CASH_OUT</option></select></Field>
              <Field label="Hour of day" hint="0–23"><input type="number" min="0" max="23" required value={form.hour_of_day} onChange={set("hour_of_day")} /></Field>
              <div className="full"><Field label="Amount"><input type="number" min="0" step="any" required value={form.amount} onChange={set("amount")} /></Field></div>
              <Field label="Sender balance before"><input type="number" min="0" step="any" required value={form.oldbalanceOrg} onChange={set("oldbalanceOrg")} /></Field>
              <Field label="Sender balance after"><input type="number" min="0" step="any" required value={form.newbalanceOrig} onChange={set("newbalanceOrig")} /></Field>
              <Field label="Recipient balance before"><input type="number" min="0" step="any" required value={form.oldbalanceDest} onChange={set("oldbalanceDest")} /></Field>
              <Field label="Recipient balance after"><input type="number" min="0" step="any" required value={form.newbalanceDest} onChange={set("newbalanceDest")} /></Field>
            </div>
            <div className="derived" aria-label="Derived signals">
              <span>Amount ÷ sender balance <b>{Number.isFinite(derived.ratio) ? `${(derived.ratio * 100).toFixed(0)}%` : "—"}</b></span>
              <span>Sender ledger mismatch <b>{money(derived.err1)}</b></span><span>Recipient ledger mismatch <b>{money(derived.err2)}</b></span>
            </div>
            {err && <div className="banner err" role="alert">{err}</div>}
            <button className="btn primary" disabled={busy}>{busy ? "Scoring…" : "Score and save transaction"}</button>
          </fieldset></form>
        </Card>

        <div className="stack">
          {!res ? (
            <Card><div className="empty"><b style={{ color: "var(--text)" }}>No transaction scored yet</b><p>Pick a preset on the left, then choose Score and save transaction. Each result is saved to history automatically.</p></div></Card>
          ) : (<>
            <Card>
              <div className="grid-2" style={{ alignItems: "center" }}>
                <div className="verdict"><Gauge p={res.probability} review={live.review} block={live.block} />
                  <Badge value={live.decision} large /><div className="muted">{pctSmart(res.probability)} fraud probability · {res.risk_level} risk</div></div>
                <div className="stack">
                  <Field label={`Block threshold · ${(live.block * 100).toFixed(0)}%`} hint={`Review from ${(live.review * 100).toFixed(0)}%. Tuned default ${(res.thresholds.default_block * 100).toFixed(0)}%. Lower catches more fraud but raises false alarms.`}>
                    <input type="range" min="0.05" max="0.99" step="0.01" value={live.block} onChange={(e) => setThr(+e.target.value)} aria-label="Block threshold" /></Field>
                  {live.decision !== res.decision && <p className="muted" style={{ fontSize: 12.5 }}>Saved record #{res.id} was decided as <b>{res.decision}</b> at {(res.threshold * 100).toFixed(0)}%.</p>}
                  <div className="row wrap"><span className="pill"><Icon n="save" size={14} />{res.id ? `Saved #${res.id}` : "Not saved"}</span>
                    {res.id && <button className="btn sm" onClick={() => nav("explain", { id: res.id })}>Compare SHAP vs LIME</button>}</div>
                </div>
              </div>
            </Card>
            <div className="narrative">{res.narrative}</div>
            <ExplanationPanel res={res} expl={expl} loading={loadingExpl} />
          </>)}
        </div>
      </div>
    </div>);
}
