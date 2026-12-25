"""POST /explanation: SHAP + LIME side by side, agreement, ablation fidelity (+ counterfactuals for credit)."""
from __future__ import annotations
import numpy as np
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from db.models import Explanation, Prediction, User
from db.session import get_session
from ..schemas import ExplanationIn
from ..security import audit, current_user
from ..services import scoring
from ..services.model_store import store

router = APIRouter(prefix="/explanation", tags=["explanation"])


def _compute(kind: str, inputs: dict, saved_shap: dict | None):
    b, eng = scoring._bundle(kind)
    if saved_shap:
        x = np.array(saved_shap["features"], dtype="float64")
    else:
        x = (scoring.fraud_features(inputs).to_numpy("float64")[0] if kind == "fraud" else scoring.credit_features(inputs))
    base, sv = eng.shap_values(x.reshape(1, -1))
    lw = eng.lime_weights(x)
    contribs = scoring._contribs(b["features"], b["labels"], x, sv[0], lw)
    fid = eng.fidelity_case(x, sv[0], lw, 5, np.random.default_rng(0))
    out = {"base_value": base, "contributions": contribs, "agreement": eng.agreement(sv[0], lw),
           "fidelity": {"k": list(range(6)), **fid}, "raw_probability": fid["shap"][0],
           "probability": float(b["calibrator"].predict([fid["shap"][0]])[0])}
    if kind == "credit":
        out["counterfactuals"] = scoring.counterfactuals(x)
    return out


@router.post("")
async def explain(body: ExplanationIn, request: Request, user: User = Depends(current_user), s: AsyncSession = Depends(get_session)):
    pred = None
    if body.prediction_id is not None:
        pred = await s.get(Prediction, body.prediction_id)
        if not pred or (user.role != "admin" and pred.user_id != user.id):
            raise HTTPException(404, "Prediction not found")
        kind, inputs = pred.kind, pred.inputs
        rows = (await s.execute(select(Explanation).where(Explanation.prediction_id == pred.id))).scalars().all()
        by = {r.method: r.payload for r in rows}
        if "lime" in by:                                   # cached: LIME is stochastic, keep the audited version
            res = {**by["lime"], "agreement": by["agreement"], "counterfactuals": by.get("counterfactual", {}).get("items")}
            res.update(prediction_id=pred.id, kind=kind, cached=True, decision=pred.decision, narrative=by["shap"].get("narrative"))
            return res
        saved = by.get("shap")
    else:
        kind, inputs, saved = body.kind, body.inputs, None
    try:
        res = await run_in_threadpool(_compute, kind, inputs, saved)
    except scoring.ModelNotReady as e:
        raise HTTPException(503, str(e))
    except Exception as e:
        raise HTTPException(422, f"Could not explain input: {e}")
    if pred:
        s.add(Explanation(prediction_id=pred.id, method="lime", payload={k: res[k] for k in ("base_value", "contributions", "fidelity", "raw_probability", "probability")}))
        s.add(Explanation(prediction_id=pred.id, method="agreement", payload=res["agreement"]))
        if res.get("counterfactuals") is not None:
            s.add(Explanation(prediction_id=pred.id, method="counterfactual", payload={"items": res["counterfactuals"]}))
        await audit(s, user, "explain", request, "prediction", pred.id, {"agreement": round(res["agreement"]["spearman"], 3)})
        await s.commit()
        res.update(prediction_id=pred.id, decision=pred.decision, narrative=(saved or {}).get("narrative"))
    res.update(kind=kind, cached=False)
    return res


@router.get("/global/{kind}")
async def global_explanation(kind: str, user: User = Depends(current_user)):
    if kind not in ("fraud", "credit"):
        raise HTTPException(404, "Unknown kind")
    ev = store.json(kind, "xai_eval.json")
    if not ev:
        raise HTTPException(503, "Run `python -m ml.evaluate_xai` to generate global explanations")
    return ev
