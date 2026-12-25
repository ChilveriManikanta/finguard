import { useCallback, useEffect, useState } from "react";
import { api } from "../lib/api";
import { downloadBlob, featureValue, pctSmart, when } from "../lib/format";
import { Badge, Card, Drawer, Empty, Icon, Skeleton, Tabs, toast, useAsync } from "../components/ui";
import { ContribBars } from "../components/charts";

const PAGE = 25;
const DECISIONS = ["ALLOW", "REVIEW", "BLOCK", "APPROVE", "REFER", "DECLINE"];

function Detail({ id, onClose }) {
  const d = useAsync(() => api.historyDetail(id), [id]);
  const x = d.data, shap = x?.explanations?.shap;
  return (
    <Drawer title={`Prediction #${id}`} onClose={onClose}>
      {d.loading ? <Skeleton h={300} /> : d.error ? <div className="banner err">{d.error.message}</div> : (<>
        <div className="row wrap"><Badge value={x.decision} large /><Badge value={x.risk_level} /><span className="muted">{x.kind === "fraud" ? "Fraud check" : "Credit score"} · {when(x.created_at)} · {x.user || "—"}</span></div>
        <div className="kv"><span>Probability</span><span>{pctSmart(x.probability)}</span>{x.score != null && <><span>Credit score</span><span>{x.score}</span></>}
          <span>Decision threshold</span><span>{(x.threshold * 100).toFixed(1)}%</span><span>Model version</span><span>{x.model_version}</span></div>
        {shap?.narrative && <div className="narrative">{shap.narrative}</div>}
        {shap?.reason_codes?.length > 0 && <div><h3 style={{ marginBottom: 8 }}>Reason codes</h3><ul className="reasons">{shap.reason_codes.map((r) => <li key={r.feature}><span className="n">{r.rank}</span><span>{r.label}</span></li>)}</ul></div>}
        {shap && <div><h3>SHAP contributions</h3><ContribBars items={shap.contributions} field="shap" top={8} /></div>}
        <div><h3 style={{ marginBottom: 8 }}>Inputs</h3><div className="kv">{Object.entries(x.inputs).map(([k, v]) => [<span key={k}>{k}{shap?.input_sources?.[k] && <small> · {shap.input_sources[k]}</small>}</span>, <span key={k + "v"} className="num">{typeof v === "number" ? featureValue(k, v) : String(v ?? "—")}</span>])}</div></div>
        {x.explanations?.lime && <p className="muted">LIME and agreement metrics were computed for this case and are stored in the audit record.</p>}
        <div><h3 style={{ marginBottom: 8 }}>Audit trail</h3><div className="kv">{x.audit.map((a, i) => [<span key={i}>{a.action} · {a.user}</span>, <span key={i + "t"}>{when(a.ts)}</span>])}</div></div>
      </>)}
    </Drawer>);
}

export default function History() {
  const [tab, setTab] = useState("pred");
  const [f, setF] = useState({ q: "", kind: "", decision: "" }); const [page, setPage] = useState(0); const [open, setOpen] = useState(null); const [q, setQ] = useState("");
  useEffect(() => { const t = setTimeout(() => { setQ(f.q); setPage(0); }, 300); return () => clearTimeout(t); }, [f.q]);
  const rows = useAsync(() => api.history({ q, kind: f.kind, decision: f.decision, limit: PAGE, offset: page * PAGE }), [q, f.kind, f.decision, page]);
  const audit = useAsync(() => (tab === "audit" ? api.audit(100) : Promise.resolve([])), [tab]);
  useEffect(() => { document.title = "History · FinGuard"; }, []);
  const total = rows.data?.total || 0;
  const exportCsv = useCallback(async () => {
    try { downloadBlob(await api.exportCsv({ q, kind: f.kind, decision: f.decision }), "finguard_history.csv"); toast("CSV exported"); } catch (e) { toast(e.message); }
  }, [q, f]);
  return (
    <div className="page">
      <div className="row between wrap"><div className="page-h"><h1>History</h1><p>Every prediction and the audit trail behind it. Open a row for its full explanation.</p></div>
        <button className="btn" onClick={exportCsv}><Icon n="download" size={16} />Export CSV</button></div>
      <Tabs value={tab} onChange={setTab} tabs={[["pred", "Predictions"], ["audit", "Audit log"]]} />
      {tab === "pred" ? (
        <Card pad={false}>
          <div className="card-b row wrap" style={{ borderBottom: "1px solid var(--line-2)" }}>
            <div className="grow" style={{ minWidth: 220, position: "relative" }}><input placeholder="Search id, decision or any input value" aria-label="Search" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} /></div>
            <select aria-label="Type" style={{ width: 150 }} value={f.kind} onChange={(e) => { setF({ ...f, kind: e.target.value }); setPage(0); }}><option value="">All types</option><option value="fraud">Fraud</option><option value="credit">Credit</option></select>
            <select aria-label="Decision" style={{ width: 150 }} value={f.decision} onChange={(e) => { setF({ ...f, decision: e.target.value }); setPage(0); }}><option value="">All decisions</option>{DECISIONS.map((d) => <option key={d}>{d}</option>)}</select>
          </div>
          {rows.loading ? <div className="card-b"><Skeleton h={260} /></div> : rows.error ? <div className="card-b"><div className="banner err">{rows.error.message}</div></div> : !rows.data.items.length ? <Empty title="No matching predictions">Adjust the filters, or score a transaction or applicant to create one.</Empty> : (
            <div className="tbl-wrap"><table>
              <thead><tr><th>ID</th><th>Time</th><th>Type</th><th>Decision</th><th className="num">Probability</th><th className="num">Score</th><th>Key inputs</th><th>Analyst</th></tr></thead>
              <tbody>{rows.data.items.map((r) => (
                <tr key={r.id} className="click" tabIndex={0} onClick={() => setOpen(r.id)} onKeyDown={(e) => e.key === "Enter" && setOpen(r.id)}>
                  <td>#{r.id}</td><td className="muted">{when(r.created_at)}</td><td>{r.kind === "fraud" ? "Fraud" : "Credit"}</td><td><Badge value={r.decision} /></td>
                  <td className="num">{pctSmart(r.probability)}</td><td className="num">{r.score ?? "—"}</td>
                  <td className="muted">{r.kind === "fraud" ? `${r.inputs.type} · ${featureValue("amount", r.inputs.amount)}` : `util ${featureValue("utilization", r.inputs.utilization)} · age ${r.inputs.age}`}</td><td className="muted">{r.user || "—"}</td></tr>))}</tbody></table></div>)}
          <div className="card-b row between"><span className="muted">{total ? `${page * PAGE + 1}–${Math.min(total, (page + 1) * PAGE)} of ${total}` : "0 results"}</span>
            <div className="row"><button className="btn sm" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button><button className="btn sm" disabled={(page + 1) * PAGE >= total} onClick={() => setPage(page + 1)}>Next</button></div></div>
        </Card>
      ) : (
        <Card pad={false}>{audit.loading ? <div className="card-b"><Skeleton h={260} /></div> : audit.error ? <div className="card-b"><div className="banner err">{audit.error.message}</div></div> :
          <div className="tbl-wrap"><table><thead><tr><th>Time</th><th>User</th><th>Action</th><th>Entity</th><th>Detail</th></tr></thead>
            <tbody>{audit.data.map((a) => <tr key={a.id}><td className="muted">{when(a.ts)}</td><td>{a.user}</td><td>{a.action}</td><td>{a.entity ? `${a.entity} #${a.entity_id}` : "—"}</td><td className="muted">{a.detail ? JSON.stringify(a.detail) : ""}</td></tr>)}</tbody></table></div>}</Card>)}
      {open != null && <Detail id={open} onClose={() => setOpen(null)} />}
    </div>);
}
