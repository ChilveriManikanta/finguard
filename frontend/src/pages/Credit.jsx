import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { CREDIT_FIELDS, CREDIT_PRESETS } from "../lib/presets";
import { featureValue, money, pctSmart } from "../lib/format";
import { Badge, Card, Field, Icon, toast } from "../components/ui";
import ExplanationPanel from "../components/ExplanationPanel";

const toPayload = (f) => Object.fromEntries(CREDIT_FIELDS.map(({ k, optional }) => [k, f[k] === "" || f[k] == null ? (optional ? null : 0) : Number(f[k])]));

function ScoreBar({ score }) {
  const t = (Math.min(Math.max(score, 300), 850) - 300) / 550;
  return (<div style={{ width: "100%" }}>
    <div style={{ height: 12, borderRadius: 6, background: "linear-gradient(90deg,var(--bad),var(--warn) 45%,var(--ok))", position: "relative" }}>
      <div style={{ position: "absolute", left: `${t * 100}%`, top: -5, width: 4, height: 22, background: "var(--text)", borderRadius: 2, transform: "translateX(-2px)" }} /></div>
    <div className="row between faint" style={{ fontSize: 12, marginTop: 4 }}><span>300</span><span>850</span></div></div>);
}

export default function Credit({ nav }) {
  const [form, setForm] = useState({ ...CREDIT_PRESETS[1].values }); const [preset, setPreset] = useState("mod");
  const [res, setRes] = useState(null), [expl, setExpl] = useState(null), [busy, setBusy] = useState(false), [loadingExpl, setLE] = useState(false), [err, setErr] = useState("");
  const [wi, setWi] = useState(null), [wiRes, setWiRes] = useState(null);
  const base = useRef(null);
  const set = (k) => (e) => { setForm({ ...form, [k]: e.target.value }); setPreset(""); setRes(null); setExpl(null); setErr(""); };

  async function submit(e) {
    e.preventDefault(); setBusy(true); setErr(""); setExpl(null); setWiRes(null);
    try {
      const inputs = toPayload(form); const r = await api.credit(inputs); base.current = inputs; setRes(r);
      setWi({ utilization: inputs.utilization, debt_ratio: inputs.debt_ratio, income: inputs.income ?? r.contributions.find((c) => c.feature === "income").value, open_lines: inputs.open_lines });
      setBusy(false); setLE(true); toast(`Saved to history as #${r.id}`);
      api.explain({ prediction_id: r.id }).then(setExpl).catch(() => {}).finally(() => setLE(false));
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  }
  // what-if simulator: debounced, never saved to history
  useEffect(() => {
    if (!wi || !base.current) return; const t = setTimeout(() => api.credit({ ...base.current, ...wi }, { save: false, cf: false }).then(setWiRes).catch(() => {}), 220);
    return () => clearTimeout(t);
  }, [wi]);
  useEffect(() => { document.title = "Credit scoring · FinGuard"; }, []);
  const changed = wiRes && wi && (wi.utilization !== base.current.utilization || wi.debt_ratio !== base.current.debt_ratio || wi.income !== (base.current.income ?? wi.income) || wi.open_lines !== base.current.open_lines);

  return (
    <div className="page">
      <div className="page-h"><h1>Detailed credit check</h1><p>Enter the full profile to explore a two-year estimate and try different scenarios. This detailed check saves its result to history.</p></div>
      <div className="split">
        <Card title="Applicant">
          <form className="stack" onSubmit={submit}><fieldset disabled={busy || loadingExpl} className="stack" style={{padding:0,margin:0,border:0,minWidth:0}}>
            <div className="chips">{CREDIT_PRESETS.map((p) => (
              <button type="button" key={p.id} className="chip" style={preset === p.id ? { borderColor: "var(--accent)", background: "var(--accent-soft)" } : null}
                onClick={() => { setForm({ ...p.values }); setPreset(p.id); setRes(null); setExpl(null); setErr(''); }}><b>{p.label}</b><span>{p.hint}</span></button>))}</div>
            <div className="form-grid">{CREDIT_FIELDS.map((f) => (
              <Field key={f.k} label={f.label} hint={f.hint}><input type="number" min={f.min} step={f.step} required={!f.optional} value={form[f.k] ?? ""} onChange={set(f.k)} /></Field>))}</div>
            {err && <div className="banner err" role="alert">{err}</div>}
            <button className="btn primary" disabled={busy}>{busy ? "Scoring…" : "Score and save applicant"}</button>
          </fieldset></form>
        </Card>

        <div className="stack">
          {!res ? <Card><div className="empty"><b style={{ color: "var(--text)" }}>No applicant scored yet</b><p>Choose a sample profile, then Score and save applicant. You will get a score, reason codes and what-if options.</p></div></Card> : (<>
            <Card>
              <div className="grid-2" style={{ alignItems: "center" }}>
                <div className="stack" style={{ justifyItems: "start" }}>
                  <div className="row"><Badge value={res.decision} large /><Badge value={res.risk_level} /><span className="faint">risk tier</span></div>
                  <div className="row" style={{ alignItems: "baseline", gap: 14 }}><span style={{ fontSize: 44, fontWeight: 600, letterSpacing: "-.03em" }}>{res.score}</span><span className="muted">credit score</span></div>
                  <ScoreBar score={res.score} />
                </div>
                <div className="stack">
                  <div className="stat"><div className="v">{pctSmart(res.probability)}</div><div className="l">probability of serious delinquency (2 years)</div></div>
                  <div className="muted" style={{ fontSize: 12.5 }}>Approve below {(res.thresholds.approve * 100).toFixed(1)}% · refer to an underwriter up to {(res.thresholds.decline * 100).toFixed(1)}% · decline above.</div>
                  <div className="row wrap"><span className="pill"><Icon n="save" size={14} />Saved #{res.id}</span><button className="btn sm" onClick={() => nav("explain", { id: res.id })}>Compare SHAP vs LIME</button></div>
                </div>
              </div>
            </Card>
            <div className="narrative">{res.narrative}</div>

            {res.reason_codes?.length > 0 && <Card title="Reason codes">
              <ul className="reasons">{res.reason_codes.map((r) => <li key={r.feature}><span className="n">{r.rank}</span><span><b>{r.label}</b> <span className="muted">· {r.text}</span></span></li>)}</ul></Card>}

            <Card title="What would change the decision">
              {!res.counterfactuals?.length ? <p className="muted">Already approved. No changes needed.</p> : (
                <div className="stack">
                  <p className="muted">Smallest changes to factors the applicant can influence. Payment history and age are never altered.</p>
                  {res.counterfactuals.map((cf, i) => (
                    <div key={i} className={`cf ${cf.achieves_target ? "hit" : ""}`}>
                      <div className="row between wrap"><b>{cf.achieves_target ? "Reaches approval" : "Improves, but not enough alone"}</b>
                        <span className="muted">→ {pctSmart(cf.new_probability)} risk · score {cf.new_score}</span></div>
                      {cf.changes.map((c) => <div className="chg" key={c.feature}><span style={{ minWidth: 130 }}>{c.label}</span>
                        <span className="num">{featureValue(c.feature, c.from)}</span><span className="arrow">→</span><b className="num">{featureValue(c.feature, c.to)}</b></div>)}
                    </div>))}
                </div>)}
            </Card>

            {wi && <Card title="What-if simulator" action={changed ? <span className="muted num">{pctSmart(wiRes.probability)} · score {wiRes.score} · <Badge value={wiRes.decision} /></span> : <span className="faint">move a slider</span>}>
              <div className="form-grid">
                {[["utilization", 0, 2, 0.01, (v) => `${(v * 100).toFixed(0)}%`], ["debt_ratio", 0, 3, 0.01, (v) => v.toFixed(2)],
                  ["income", 500, 20000, 100, (v) => money(v)], ["open_lines", 0, 25, 1, (v) => v]].map(([k, lo, hi, st, fmt]) => (
                  <Field key={k} label={`${CREDIT_FIELDS.find((f) => f.k === k).label} · ${fmt(wi[k])}`}>
                    <input type="range" min={lo} max={hi} step={st} value={wi[k]} onChange={(e) => setWi({ ...wi, [k]: +e.target.value })} /></Field>))}
              </div>
              <p className="faint" style={{ fontSize: 12.5, marginTop: 10 }}>Simulations are not saved to history.</p>
            </Card>}
            <ExplanationPanel res={res} expl={expl} loading={loadingExpl} />
          </>)}
        </div>
      </div>
    </div>);
}
