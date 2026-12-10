import { useEffect } from "react";
import { api, useApi } from "../lib/api";
import { pct, pctSmart, when } from "../lib/format";
import { Badge, Card, Empty, Kpi, Skeleton, useAsync } from "../components/ui";
import { TrendChart } from "../components/charts";

export default function Dashboard({ nav }) {
  const { mode } = useApi();
  const s = useAsync(() => api.stats(), [mode]);
  const recent = useAsync(() => api.history({ limit: 6 }), [mode]);
  useEffect(() => { document.title = "Dashboard · FinGuard"; }, []);
  const d = s.data, demo = mode === "demo";
  return (
    <div className="page">
      <Card pad={false}><div className="hero"><div className="stack" style={{ gap: 8 }}>
        <h1>Every fraud and credit decision, with the reasons attached</h1>
        <p className="muted" style={{ maxWidth: "58ch" }}>Gradient-boosted models score transactions and applicants. SHAP, LIME and counterfactuals show what drove each result, so analysts can check it and customers can be told why.</p></div>
        <div className="row wrap"><button className="btn primary" onClick={() => nav("fraud")}>Check a transaction</button><button className="btn" onClick={() => nav("credit")}>Score an applicant</button><button className="btn ghost" onClick={() => nav("history")}>Review history</button></div></div></Card>
      {demo && <div className="banner" role="status"><b>Demo mode.</b> The API is not reachable, so counts and the volume chart are sample data. Model metrics come from the last real training run; predictions use a simplified stand-in scorer.</div>}
      <div className="kpis">
        <Kpi label="Analyses recorded" value={d?.total} sub={d && `${d.fraud} fraud · ${d.credit} credit`} loading={s.loading} />
        <Kpi label="Flagged or referred" value={d?.flagged} sub={d && d.total ? `${pct(d.flagged / d.total, 0)} of all analyses` : "—"} loading={s.loading} />
        <Kpi label="Average credit score" value={d?.avg_credit_score ?? "—"} sub="applicants scored" loading={s.loading} />
        <Kpi label="Fraud model PR-AUC" value={d?.model.fraud_pr_auc?.toFixed(3) ?? "—"} sub="held-out test, realistic base rate" loading={s.loading} />
        <Kpi label="Credit model ROC-AUC" value={d?.model.credit_roc_auc?.toFixed(3) ?? "—"} sub={d?.model.credit_ks ? `KS ${d.model.credit_ks.toFixed(2)}` : ""} loading={s.loading} />
      </div>
      <div className="grid-2" style={{ gridTemplateColumns: "minmax(0,1.6fr) minmax(0,1fr)" }}>
        <Card title="Volume, last 14 days" action={demo || d?.demoTrend ? <span className="pill"><i className="dot demo" />sample data</span> : null}>
          {s.loading ? <Skeleton /> : d?.trend?.some((t) => t.fraud + t.credit) ? <TrendChart data={d.trend} /> : <Empty title="No activity yet">Scored cases appear here. Run python backend/seed_demo.py for sample history.</Empty>}</Card>
        <Card title="Recent decisions" pad={false}>
          {recent.loading ? <div className="card-b"><Skeleton h={220} /></div> : !recent.data?.items?.length ? <Empty title="Nothing scored yet">Check a transaction to get started.</Empty> :
            <div className="tbl-wrap"><table><tbody>{recent.data.items.map((r) => (
              <tr key={r.id} className="click" onClick={() => nav("explain", { id: r.id })}><td><b>#{r.id}</b><div className="faint" style={{ fontSize: 12 }}>{when(r.created_at)}</div></td>
                <td>{r.kind === "fraud" ? "Fraud" : "Credit"}</td><td><Badge value={r.decision} /></td><td className="num">{pctSmart(r.probability)}</td></tr>))}</tbody></table></div>}</Card>
      </div>
    </div>);
}
