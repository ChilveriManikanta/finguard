import { useState } from "react";
import { Card, Seg, Skeleton } from "./ui";
import { ContribBars, Waterfall } from "./charts";
import { num, pct } from "../lib/format";

/** SHAP bars / waterfall / LIME for one prediction. `expl` (SHAP+LIME+agreement) loads after the prediction returns. */
export default function ExplanationPanel({ res, expl, loading }) {
  const [view, setView] = useState("shap");
  const items = expl?.contributions || res.contributions;
  return (
    <Card title="Why this result" action={<Seg value={view} onChange={setView} options={[["shap", "SHAP"], ["waterfall", "Waterfall"], ["lime", "LIME"]]} />}>
      <div className="stack">
        <div className="legend"><span><i style={{ background: "var(--bad)" }} />raises risk</span><span><i style={{ background: "var(--ok)" }} />lowers risk</span></div>
        {view === "shap" && <ContribBars items={items} field="shap" />}
        {view === "waterfall" && <Waterfall base={res.base_value} items={items} />}
        {view === "lime" && (loading ? <Skeleton h={240} /> : items[0]?.lime != null ? <ContribBars items={items} field="lime" /> : <p className="muted">LIME weights are unavailable for this case.</p>)}
        {expl?.agreement && (
          <div className="row wrap" style={{ gap: 8 }}>
            <span className="pill" title="Spearman rank correlation of |SHAP| and |LIME|">SHAP–LIME rank agreement <b>{num(expl.agreement.spearman, 2)}</b></span>
            <span className="pill">Top-3 overlap <b>{pct(expl.agreement.top_k_overlap, 0)}</b></span>
            <span className="pill">Sign agreement <b>{pct(expl.agreement.sign_agreement, 0)}</b></span>
            {expl.demo && <span className="pill">illustrative (demo)</span>}
          </div>)}
        <p className="faint" style={{ fontSize: 12.5 }}>Values are in log-odds of the model’s risk score. They explain what the model used, not what causes fraud or default.</p>
      </div>
    </Card>);
}
