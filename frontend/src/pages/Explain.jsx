import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { featureValue, num, pct, pctSmart, when } from "../lib/format";
import { Badge, Card, Empty, Seg, Skeleton, Tabs, useAsync } from "../components/ui";
import { ConfusionMatrix, ContribBars, Curve, FidelityChart, GlobalBars } from "../components/charts";

const MODEL_NAMES = { logistic_regression: "Logistic Regression", random_forest: "Random Forest", xgboost: "XGBoost (deployed)" };
const COLS = [["roc_auc", "ROC-AUC", 4], ["pr_auc", "PR-AUC", 4], ["precision", "Precision", 3], ["recall", "Recall", 3], ["f1", "F1", 3], ["ks", "KS", 3], ["gini", "Gini", 3]];

function CaseTab({ id, nav }) {
  const recent = useAsync(() => api.history({ limit: 40 }), []);
  const [sel, setSel] = useState(id || null);
  useEffect(() => { if (!sel && recent.data?.items?.length) setSel(recent.data.items[0].id); }, [recent.data, sel]);
  const ex = useAsync(() => (sel ? api.explain({ prediction_id: +sel }) : Promise.resolve(null)), [sel]);
  if (recent.loading) return <Skeleton />;
  if (!recent.data?.items?.length) return <Card><Empty title="No cases to explain yet">Score a transaction or applicant first, then come back to compare its SHAP and LIME explanations.
    <div className="row" style={{ justifyContent: "center", marginTop: 10 }}><button className="btn primary" onClick={() => nav("fraud")}>Score a transaction</button><button className="btn" onClick={() => nav("credit")}>Score an applicant</button></div></Empty></Card>;
  const e = ex.data;
  return (
    <div className="stack">
      <div className="row wrap"><label htmlFor="case" className="muted">Case</label>
        <select id="case" style={{ maxWidth: 460 }} value={sel || ""} onChange={(x) => setSel(x.target.value)}>
          {recent.data.items.map((r) => <option key={r.id} value={r.id}>#{r.id} · {r.kind} · {r.decision} · {pctSmart(r.probability)} · {when(r.created_at)}</option>)}</select></div>
      {ex.loading ? <Skeleton h={320} /> : ex.error ? <div className="banner err">{ex.error.message}</div> : e && (<>
        <div className="narrative">{e.narrative || "No narrative stored for this case."}</div>
        <div className="grid-2">
          <Card title="SHAP" action={<span className="pill"><i className="dot" style={{ background: "var(--accent)" }} />exact for trees</span>}><ContribBars items={e.contributions} field="shap" top={9} /></Card>
          <Card title="LIME" action={<span className="pill"><i className="dot" style={{ background: "var(--lime)" }} />local surrogate</span>}><ContribBars items={e.contributions} field="lime" top={9} /></Card>
        </div>
        <div className="grid-2">
          <Card title="Do they agree?"><div className="grid-3" style={{ gridTemplateColumns: "repeat(3,1fr)" }}>
            <div className="stat"><div className="v">{num(e.agreement.spearman, 2)}</div><div className="l">Spearman rank</div></div>
            <div className="stat"><div className="v">{pct(e.agreement.top_k_overlap, 0)}</div><div className="l">Top-3 overlap</div></div>
            <div className="stat"><div className="v">{pct(e.agreement.sign_agreement, 0)}</div><div className="l">Sign agreement</div></div></div>
            <p className="muted" style={{ marginTop: 12 }}>{e.agreement.spearman >= 0.6 ? "Both methods rank the drivers similarly, so the explanation is robust." : "The methods rank features differently. Treat the SHAP ranking as primary and the LIME view as a sanity check."}
              {e.cached ? " (LIME result cached from the audit record.)" : ""}</p></Card>
          <Card title="Remove the top factors, does risk drop?"><FidelityChart {...e.fidelity} height={220} /></Card>
        </div>
        {e.counterfactuals?.length > 0 && <Card title="Counterfactual guidance"><ul className="reasons">{e.counterfactuals.map((cf, i) => <li key={i}><span className="n">{i + 1}</span><span>{cf.changes.map((c) => `${c.label}: ${featureValue(c.feature, c.from)} → ${featureValue(c.feature, c.to)}`).join(" and ")} <span className="muted">· risk {pctSmart(cf.new_probability)}</span></span></li>)}</ul></Card>}
      </>)}
    </div>);
}

function ReportTab({ view }) {
  const [kind, setKind] = useState("credit");
  const r = useAsync(() => api.report(kind), [kind]);
  const m = r.data?.metrics, x = r.data?.xai_eval;
  return (
    <div className="stack">
      <Seg value={kind} onChange={setKind} options={[["credit", "Credit scoring"], ["fraud", "Fraud detection"]]} />
      {r.loading ? <Skeleton h={300} /> : r.error ? <div className="banner err">{r.error.message}</div> : (<>
        {view === "global" && <Card title="Global feature importance (mean |SHAP|)">{x ? <GlobalBars data={x.global_importance} /> : <Empty title="Not generated">Run python -m ml.evaluate_xai</Empty>}</Card>}
        {view === "fidelity" && x && (<>
          <div className="grid-2">
            <Card title={`Ablation fidelity · ${x.n_cases} held-out cases`}><FidelityChart k={x.fidelity.k} {...x.fidelity.mean_probability} />
              <p className="muted" style={{ marginTop: 8 }}>{x.fidelity.note}</p></Card>
            <Card title="SHAP vs LIME agreement"><div className="stack">
              <div className="grid-3" style={{ gridTemplateColumns: "repeat(3,1fr)" }}>
                <div className="stat"><div className="v">{num(x.agreement.spearman, 2)}</div><div className="l">Mean Spearman</div></div>
                <div className="stat"><div className="v">{pct(x.agreement.top_k_overlap, 0)}</div><div className="l">Top-3 overlap</div></div>
                <div className="stat"><div className="v">{pct(x.agreement.sign_agreement, 0)}</div><div className="l">Sign agreement</div></div></div>
              <div className="kv">{Object.entries(x.fidelity.mean_drop_at_k3).map(([k, v]) => [<span key={k}>Probability drop after removing top 3 · {k.toUpperCase()}</span>, <span key={k + "v"} className="num">{pct(v, 1)}</span>])}</div>
              <p className="muted">{kind === "fraud" ? "LIME agrees weakly with SHAP on fraud: money amounts are heavy-tailed, which makes LIME’s random perturbations unstable. SHAP’s ranking is clearly more faithful than random." : "On credit data the two methods broadly agree, and both beat a random ranking."}</p></div></Card>
          </div></>)}
        {view === "models" && m && (<>
          <Card title="Model comparison (held-out test set, tuned thresholds)" pad={false}><div className="tbl-wrap"><table>
            <thead><tr><th>Model</th>{COLS.map(([, l]) => <th key={l} className="num">{l}</th>)}<th className="num">Threshold</th></tr></thead>
            <tbody>{Object.entries(m.models).map(([name, v]) => <tr key={name}><td><b>{MODEL_NAMES[name]}</b></td>
              {COLS.map(([k, , d]) => { const best = Math.max(...Object.values(m.models).map((z) => z.tuned[k])) === v.tuned[k]; return <td key={k} className={`num ${best ? "best" : ""}`}>{num(v.tuned[k], d)}</td>; })}
              <td className="num">{num(v.tuned.threshold, 3)}</td></tr>)}</tbody></table></div></Card>
          <p className="muted" style={{ maxWidth: "80ch" }}>{kind === "fraud" ? "Test data keeps PaySim’s realistic ~0.3% fraud rate (only the training split was undersampled). PaySim is synthetic with an obvious balance-emptying pattern, so these scores are optimistic compared with real transaction data." : "Thresholds are tuned for F1 on a validation split, not fixed at 0.5. Probabilities are Platt-calibrated on the validation split."}</p>
          <div className="grid-3">
            <Card title="Confusion matrix · XGBoost"><ConfusionMatrix m={m.models.xgboost.tuned.confusion} /></Card>
            <Card title="Precision–recall curve"><Curve points={m.models.xgboost.curves.pr} xLabel="Recall" yLabel="Precision" /></Card>
            <Card title="ROC curve"><Curve points={m.models.xgboost.curves.roc} xLabel="False-positive rate" yLabel="True-positive rate" /></Card>
          </div>
          {r.data.fairness && <Card title="Age-group fairness (credit)" pad={false}><div className="tbl-wrap"><table>
            <thead><tr><th>Age group</th><th className="num">Applicants</th><th className="num">Default rate</th><th className="num">Flagged high-risk</th><th className="num">Recall (TPR)</th><th className="num">False-positive rate</th><th className="num">AUC</th></tr></thead>
            <tbody>{r.data.fairness.groups.map((g) => <tr key={g.group}><td><b>{g.group}</b></td><td className="num">{g.n.toLocaleString()}</td><td className="num">{pct(g.base_rate)}</td><td className="num">{pct(g.flag_rate)}</td><td className="num">{pct(g.tpr)}</td><td className="num">{pct(g.fpr)}</td><td className="num">{num(g.auc, 3)}</td></tr>)}</tbody></table></div>
            <div className="card-b row wrap"><span className="pill">Parity gap <b>{pct(r.data.fairness.summary.demographic_parity_diff)}</b></span><span className="pill">Equal-opportunity gap <b>{pct(r.data.fairness.summary.equal_opportunity_diff)}</b></span>
              <span className="pill">FPR gap <b>{pct(r.data.fairness.summary.fpr_diff)}</b></span><span className="pill">Disparate-impact ratio <b>{num(r.data.fairness.summary.disparate_impact_ratio, 2)}</b></span></div>
            <div className="card-b muted" style={{ paddingTop: 0 }}>{r.data.fairness.summary.note}</div></Card>}
        </>)}
      </>)}
    </div>);
}

export default function Explain({ params, nav }) {
  const [tab, setTab] = useState(params.id ? "case" : "case");
  useEffect(() => { document.title = "Explainability · FinGuard"; }, []);
  return (
    <div className="page">
      <div className="page-h"><h1>Explainability</h1><p>Compare SHAP and LIME on the same decision, see what drives the models overall, and test whether the explanations are trustworthy.</p></div>
      <Tabs value={tab} onChange={setTab} tabs={[["case", "Case comparison"], ["global", "Global importance"], ["fidelity", "Fidelity & agreement"], ["models", "Models & fairness"]]} />
      {tab === "case" ? <CaseTab id={params.id} nav={nav} /> : <ReportTab key={tab} view={tab} />}
    </div>);
}
