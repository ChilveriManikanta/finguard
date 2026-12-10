from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession
from db.models import User
from db.session import DATABASE_URL, get_session
from ..security import current_user
from ..services.model_store import store

router = APIRouter(tags=["meta"])


@router.get("/health")
async def health(s: AsyncSession = Depends(get_session)):
    try:
        await s.execute(text("SELECT 1")); db = "ok"
    except Exception as e:  # pragma: no cover
        db = f"error: {e}"
    return {"status": "ok" if db == "ok" else "degraded", "db": db, "database": DATABASE_URL.split(":")[0],
            "models": {"fraud": store.ready("fraud"), "credit": store.ready("credit")},
            "version": (store.bundles.get("fraud") or store.bundles.get("credit") or {}).get("version")}


@router.get("/models/{kind}")
async def model_report(kind: str, user: User = Depends(current_user)):
    if kind not in ("fraud", "credit"):
        raise HTTPException(404, "Unknown kind")
    m = store.json(kind, "metrics.json")
    if not m:
        raise HTTPException(503, "No metrics yet. Run `python -m ml.train_all`.")
    return {"metrics": m, "xai_eval": store.json(kind, "xai_eval.json"), "fairness": store.json(kind, "fairness.json")}
