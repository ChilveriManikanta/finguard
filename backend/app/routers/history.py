from __future__ import annotations
import csv, io
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import StreamingResponse
from sqlalchemy import String, cast, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from db.models import AuditLog, Explanation, Prediction, User
from db.session import get_session
from ..security import audit, current_user
from ..services.model_store import store

router = APIRouter(tags=["history"])
FLAGGED = ("BLOCK", "REVIEW", "DECLINE", "REFER")


def _row(p: Prediction) -> dict:
    return {"id": p.id, "kind": p.kind, "created_at": p.created_at.isoformat(), "user": p.user.username if p.user else None,
            "inputs": p.inputs, "probability": p.probability, "decision": p.decision, "risk_level": p.risk_level,
            "score": p.score, "threshold": p.threshold, "model_version": p.model_version}


def _scope(q,user):
    return q if user.role == "admin" else q.where(Prediction.user_id == user.id)


def _filters(q, user, kind, decision, search, date_from, date_to):
    q = _scope(q,user)
    if kind: q = q.where(Prediction.kind == kind)
    if decision: q = q.where(Prediction.decision == decision.upper())
    if search:
        like = f"%{search}%"
        q = q.where(or_(cast(Prediction.id, String) == search.lstrip('#'), Prediction.decision.ilike(like),
                        Prediction.risk_level.ilike(like), cast(Prediction.inputs, String).ilike(like)))
    if date_from: q = q.where(Prediction.created_at >= date_from)
    if date_to: q = q.where(Prediction.created_at <= date_to)
    return q


@router.get("/history")
async def list_history(kind: str | None = None, decision: str | None = None, q: str | None = None,
                       date_from: datetime | None = None, date_to: datetime | None = None,
                       limit: int = Query(50, ge=1, le=500), offset: int = Query(0, ge=0),
                       user: User = Depends(current_user), s: AsyncSession = Depends(get_session)):
    base = _filters(select(Prediction), user, kind, decision, q, date_from, date_to)
    total = (await s.execute(_filters(select(func.count(Prediction.id)), user, kind, decision, q, date_from, date_to))).scalar_one()
    rows = (await s.execute(base.order_by(Prediction.created_at.desc(), Prediction.id.desc()).limit(limit).offset(offset))).scalars().all()
    return {"total": total, "items": [_row(r) for r in rows]}


@router.get("/history/export.csv")
async def export_csv(request: Request, kind: str | None = None, decision: str | None = None, q: str | None = None,
                     date_from: datetime | None = None, date_to: datetime | None = None,
                     user: User = Depends(current_user), s: AsyncSession = Depends(get_session)):
    rows = (await s.execute(_filters(select(Prediction), user, kind, decision, q, date_from, date_to)
                            .order_by(Prediction.created_at.desc()).limit(50_000))).scalars().all()
    buf = io.StringIO(); w = csv.writer(buf)
    keys = sorted({k for r in rows for k in r.inputs})
    w.writerow(["id", "created_at", "kind", "user", "decision", "risk_level", "probability", "score", "threshold", "model_version", *keys])
    for r in rows:
        w.writerow([r.id, r.created_at.isoformat(), r.kind, r.user.username if r.user else "", r.decision, r.risk_level,
                    f"{r.probability:.6f}", r.score if r.score is not None else "", f"{r.threshold:.6f}", r.model_version,
                    *[r.inputs.get(k, "") for k in keys]])
    await audit(s, user, "export_history", request, detail={"rows": len(rows)}); await s.commit()
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": 'attachment; filename="finguard_history.csv"'})


@router.get("/history/stats")
async def stats(days: int = Query(14, ge=1, le=366), user: User = Depends(current_user), s: AsyncSession = Depends(get_session)):
    def query(*columns):
        return _scope(select(*columns),user)
    total = (await s.execute(query(func.count(Prediction.id)))).scalar_one()
    by_kind = dict((await s.execute(query(Prediction.kind, func.count()).group_by(Prediction.kind))).all())
    by_dec = dict((await s.execute(query(Prediction.decision, func.count()).group_by(Prediction.decision))).all())
    avg_score = (await s.execute(query(func.avg(Prediction.score)).where(Prediction.kind == "credit"))).scalar()
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = (await s.execute(query(Prediction.created_at, Prediction.kind, Prediction.decision).where(Prediction.created_at >= since))).all()
    trend: dict = defaultdict(lambda: {"fraud": 0, "credit": 0, "flagged": 0})
    for ts, k, d in rows:
        day = ts.date().isoformat(); trend[day][k] += 1; trend[day]["flagged"] += d in FLAGGED
    series = []
    for i in range(days - 1, -1, -1):
        d = (datetime.now(timezone.utc) - timedelta(days=i)).date().isoformat()
        series.append({"date": d, **trend[d]})
    fm = (store.json("fraud", "metrics.json") or {}).get("models", {}).get("xgboost", {}).get("tuned", {})
    cm = (store.json("credit", "metrics.json") or {}).get("models", {}).get("xgboost", {}).get("tuned", {})
    return {"total": total, "fraud": by_kind.get("fraud", 0), "credit": by_kind.get("credit", 0),
            "flagged": sum(v for k, v in by_dec.items() if k in FLAGGED), "decisions": by_dec,
            "avg_credit_score": round(avg_score) if avg_score else None, "trend": series,
            "model": {"fraud_roc_auc": fm.get("roc_auc"), "fraud_pr_auc": fm.get("pr_auc"),
                      "credit_roc_auc": cm.get("roc_auc"), "credit_ks": cm.get("ks")}}


@router.get("/history/{pid}")
async def detail(pid: int, user: User = Depends(current_user), s: AsyncSession = Depends(get_session)):
    p = await s.get(Prediction, pid)
    if not p or (user.role != "admin" and p.user_id != user.id):
        raise HTTPException(404, "Prediction not found")
    ex = (await s.execute(select(Explanation).where(Explanation.prediction_id == pid))).scalars().all()
    audits = (await s.execute(select(AuditLog).where(AuditLog.entity == "prediction", AuditLog.entity_id == pid)
                              .order_by(AuditLog.ts))).scalars().all()
    return {**_row(p), "explanations": {e.method: e.payload for e in ex},
            "audit": [{"ts": a.ts.isoformat(), "user": a.username, "action": a.action, "detail": a.detail} for a in audits]}


@router.get("/audit")
async def audit_log(limit: int = Query(100, ge=1, le=500), action: str | None = None,
                    user: User = Depends(current_user), s: AsyncSession = Depends(get_session)):
    q = select(AuditLog).order_by(AuditLog.ts.desc()).limit(limit)
    if user.role != "admin": q = q.where(AuditLog.user_id == user.id)
    if action: q = q.where(AuditLog.action == action)
    rows = (await s.execute(q)).scalars().all()
    return [{"id": a.id, "ts": a.ts.isoformat(), "user": a.username, "action": a.action, "entity": a.entity,
             "entity_id": a.entity_id, "detail": a.detail, "ip": a.ip} for a in rows]
