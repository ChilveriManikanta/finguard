from __future__ import annotations
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.ext.asyncio import AsyncSession
from db.models import Explanation, Prediction, User
from db.session import get_session
from ..schemas import CreditIn, FraudIn, PredictionOut
from ..security import audit, current_user
from ..services import scoring

router = APIRouter(prefix="/predict", tags=["predict"])


async def _persist(s: AsyncSession, user: User, request: Request, res: dict, inputs: dict) -> dict:
    row = Prediction(kind=res["kind"], user_id=user.id, inputs=inputs, probability=res["probability"],
                     raw_probability=res["raw_probability"], decision=res["decision"], risk_level=res["risk_level"],
                     score=res["score"], threshold=res["threshold"], model_version=res["model_version"])
    s.add(row)
    await s.flush()
    s.add(Explanation(prediction_id=row.id, method="shap", payload={
        "input_sources": res.get("input_sources", {}), "base_value": res["base_value"], "contributions": res["contributions"], "narrative": res["narrative"],
        "reason_codes": res.get("reason_codes"), "features": res["features"], "thresholds": res["thresholds"]}))
    await audit(s, user, f"predict_{res['kind']}", request, "prediction", row.id, {"decision": res["decision"], "p": round(res["probability"], 5)})
    await s.commit()
    res["id"], res["created_at"] = row.id, row.created_at.isoformat()
    return res


def _guard(e: Exception):
    if isinstance(e, scoring.ModelNotReady):
        raise HTTPException(503, str(e))
    raise e


@router.post("/fraud", response_model=PredictionOut)
async def predict_fraud(body: FraudIn, request: Request, user: User = Depends(current_user), s: AsyncSession = Depends(get_session)):
    inputs = body.model_dump(exclude={"save", "threshold", "step"})
    try:
        res = await run_in_threadpool(scoring.predict_fraud, inputs, body.threshold)
    except Exception as e:
        _guard(e)
    return await _persist(s, user, request, res, inputs) if body.save else res


@router.post("/credit", response_model=PredictionOut)
async def predict_credit(body: CreditIn, request: Request, user: User = Depends(current_user), s: AsyncSession = Depends(get_session)):
    inputs = body.model_dump(exclude={"save", "with_counterfactuals"})
    try:
        res = await run_in_threadpool(scoring.predict_credit, inputs, body.with_counterfactuals)
    except Exception as e:
        _guard(e)
    return await _persist(s, user, request, res, inputs) if body.save else res
