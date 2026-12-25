"""Authenticated, compact interfaces. Preserve the original detailed endpoints."""
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.ext.asyncio import AsyncSession
from db.models import User
from db.session import get_session
from ..security import current_user
from ..services import contract, scoring
from ..services.checks import CheckError, normalize, summary
from .predict import _persist

router = APIRouter(prefix="/quick",tags=["Quick checks"])

class Transaction(contract.Transaction):
    save: bool=False


class Applicant(contract.Applicant):
    save: bool=False


async def _check(kind,body,request,user,s):
    try:
        inputs,source=normalize(kind,body.model_dump(exclude={"save"},exclude_none=True))
        function=scoring.predict_fraud if kind=="fraud" else scoring.predict_credit
        res=await run_in_threadpool(function,inputs)
    except CheckError as e:
        raise HTTPException(422,detail={"field":e.field,"message":str(e)}) from e
    except scoring.ModelNotReady as e:
        raise HTTPException(503,detail="Model unavailable. Check the saved model files.") from e
    payload=summary(kind,inputs,source,res)
    if body.save:
        res["input_sources"]=source
        saved=await _persist(s,user,request,res,inputs)
        payload.update(id=saved["id"],created_at=saved["created_at"])
    return payload

@router.post("/fraud")
async def transaction(body:Transaction, request:Request, user:User=Depends(current_user),s:AsyncSession=Depends(get_session)):
    return await _check("fraud",body,request,user,s)

@router.post("/credit")
async def applicant(body:Applicant, request:Request, user:User=Depends(current_user),s:AsyncSession=Depends(get_session)):
    return await _check("credit",body,request,user,s)
