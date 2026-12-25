"""FinGuard institution pilot, offline models and explicit review only."""
from collections import defaultdict
from contextlib import asynccontextmanager
from functools import lru_cache
import hashlib
import json
from pathlib import Path
from threading import Lock
from time import monotonic
from typing import Annotated, Literal
from uuid import UUID

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field
from starlette.concurrency import run_in_threadpool
from backend.app.services.checks import ROOT, CheckError, normalize
from backend.app.services.contract import Applicant, Transaction
from backend.portable import model, run
from .store import Store, Conflict, REASONS

WEB=Path(__file__).parent/"web"
MAX_BYTES=65536
BEARER=HTTPBearer(auto_error=False)
POLICY="review-1"
PRIORITY={"ALLOW":"lower","APPROVE":"lower","REVIEW":"review","REFER":"review","BLOCK":"higher","DECLINE":"higher"}


class Fraud(BaseModel):
    model_config=ConfigDict(extra="forbid")
    kind: Literal["fraud"]
    reference: UUID
    inputs: Transaction


class Credit(BaseModel):
    model_config=ConfigDict(extra="forbid")
    kind: Literal["credit"]
    reference: UUID
    inputs: Applicant


Case=Annotated[Fraud|Credit,Field(discriminator="kind")]


class Batch(BaseModel):
    model_config=ConfigDict(extra="forbid")
    cases: list[Case]=Field(min_length=1,max_length=10)


class Review(BaseModel):
    model_config=ConfigDict(extra="forbid",strict=True)
    version: int=Field(ge=1)
    state: Literal["needs_evidence","escalated","reviewed"]
    reason: str=Field(min_length=2,max_length=40)


class Limits:
    """Per-credential, per-process fixed window. Use one local worker."""
    def __init__(self,capacity):
        self.capacity=capacity
        self.lock=Lock()
        self.window=0
        self.used=defaultdict(int)

    def charge(self,user,cost):
        key=(user["org"],user["actor"])
        with self.lock:
            minute=int(monotonic()//60)
            if minute!=self.window:
                self.used.clear()
                self.window=minute
            if self.used[key]+cost>self.capacity:
                raise HTTPException(429,"Request budget reached. Try again in a minute.",headers={"Retry-After":"60"})
            self.used[key]+=cost


@lru_cache(maxsize=2)
def metadata(kind):
    m=model(kind)
    return {"model_version":m["version"],"bundle_sha256":m["origin"],"policy":POLICY,
            "evaluation":"simulated post-transaction review" if kind=="fraud" else "two-year delinquency research",
            "calibration":"Platt","thresholds":m["thresholds"]}


def make_report(case):
    values=case.inputs.model_dump(exclude_none=True)
    canonical=json.dumps([case.kind,values],sort_keys=True,separators=(",",":"),allow_nan=False)
    fingerprint=hashlib.sha256(canonical.encode()).hexdigest()
    result=run(case.kind,values)
    info=result["review"]
    xai=result["explanation"]
    # Do not store raw requests, entered amounts, ages, account IDs or contact data.
    # Even reduced model reports are sensitive and require access controls.
    impacts=[{k:item[k] for k in ("feature","name","impact","assumed")} for item in xai["items"]]
    report={**metadata(case.kind),"probability":result["probability"],"score":result["score"],
            "band":PRIORITY[result["decision"]],"human_review_required":True,
            "flags":info["flags"],"assumptions":info["assumed"],"derived":info["calculated"],
            "explanation":{**xai,"items":impacts}}
    return str(case.reference),fingerprint,case.kind,report


def create_app(path,capacity=120):
    db=Store(path)
    limits=Limits(capacity)

    @asynccontextmanager
    async def lifespan(_):
        for kind in ("fraud","credit"):
            await run_in_threadpool(model,kind)
        yield

    app=FastAPI(title="FinGuard institution review",version="1.0.0",lifespan=lifespan,
                description="Offline research pilot for de-identified examples. No payment or lending actions.",
                docs_url=None,redoc_url=None,openapi_url="/v1/openapi.json")

    @app.middleware("http")
    async def limit_request(request:Request,call_next):
        if request.method in ("POST","PUT","PATCH"):
            length=request.headers.get("content-length","")
            if not length.isdigit() or len(length)>8 or request.headers.get("transfer-encoding"):
                return JSONResponse({"detail":"A Content-Length is required."},411)
            if int(length)>MAX_BYTES:
                return JSONResponse({"detail":"Request exceeds 64 KiB."},413)
            if request.headers.get("content-type","").split(";")[0].strip().lower()!="application/json":
                return JSONResponse({"detail":"Use application/json."},415)
        response=await call_next(request)
        response.headers.update({"Cache-Control":"no-store","X-Content-Type-Options":"nosniff",
                                 "Referrer-Policy":"no-referrer","X-Frame-Options":"DENY",
                                 "Content-Security-Policy":"default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'"})
        return response

    @app.exception_handler(RequestValidationError)
    async def validation(request,err):
        # Avoid reflecting original body, unknown fields or submitted secrets.
        return JSONResponse({"detail":"Invalid request. Check kind, reference UUID, fields and numeric ranges."},422)

    @app.exception_handler(Conflict)
    async def conflict(request,err):
        return JSONResponse({"detail":str(err)},409)

    @app.exception_handler(CheckError)
    async def invalid_value(request,err):
        return JSONResponse({"detail":str(err),"field":err.field},422)

    def current(credentials:HTTPAuthorizationCredentials|None=Depends(BEARER)):
        user=db.identify(credentials.credentials) if credentials else None
        if not user:
            raise HTTPException(401,"Enter a valid institution key.",headers={"WWW-Authenticate":"Bearer"})
        limits.charge(user,1)
        return user

    def ingest(cases,user):
        if user["role"]!="analyst":
            raise HTTPException(403,"Only analysts can submit cases.")
        limits.charge(user,4*len(cases))
        if len({c.reference for c in cases})!=len(cases):
            raise HTTPException(422,"Use a unique reference for each case.")
        for index,case in enumerate(cases,1):
            try:
                normalize(case.kind,case.inputs.model_dump(exclude_none=True))
            except CheckError as e:
                raise HTTPException(422,f"Case {index}. {e}") from e
        return db.submit(user,[make_report(c) for c in cases])

    @app.get("/",include_in_schema=False)
    def homepage():
        return FileResponse(WEB/"index.html")

    @app.get("/app.css",include_in_schema=False)
    def style():
        return FileResponse(WEB/"app.css",media_type="text/css")

    @app.get("/app.js",include_in_schema=False)
    def script():
        return FileResponse(WEB/"app.js",media_type="text/javascript")

    @app.get("/checks",include_in_schema=False)
    def checks():
        # The single-file app has its own CSP and runs offline as a download.
        return FileResponse(ROOT/"FinGuard.html",filename="FinGuard.html",media_type="application/octet-stream")

    @app.get("/health")
    def health():
        return {"status":"ready","mode":"review_only"}

    @app.get("/v1/me")
    def me(user=Depends(current)):
        return {**user,"reasons":{k:sorted(v) for k,v in REASONS.items()}}

    @app.get("/v1/models")
    def models(user=Depends(current)):
        return {name:metadata(name) for name in ("fraud","credit")}

    @app.get("/v1/summary")
    def summary(user=Depends(current)):
        return db.stats(user)

    @app.post("/v1/cases")
    def create(case:Case,user=Depends(current)):
        return ingest([case],user)[0]

    @app.post("/v1/batch")
    def batch(body:Batch,user=Depends(current)):
        return {"items":ingest(body.cases,user)}

    @app.get("/v1/cases")
    def queue(state:Literal["queued","needs_evidence","escalated","reviewed"]|None=None,
              kind:Literal["credit","fraud"]|None=None,limit:int=Query(25,ge=1,le=100),
              offset:int=Query(0,ge=0,le=1000000),user=Depends(current)):
        return db.list(user,state,kind,limit,offset)

    @app.get("/v1/cases/{case_id}")
    def detail(case_id:UUID,user=Depends(current)):
        item=db.detail(user,str(case_id))
        if not item:
            raise HTTPException(404,"Case not found.")
        return item

    @app.post("/v1/cases/{case_id}/review")
    def transition(case_id:UUID,body:Review,user=Depends(current)):
        if user["role"]!="reviewer":
            raise HTTPException(403,"A reviewer key is required.")
        try:
            item=db.update(user,str(case_id),body.version,body.state,body.reason)
        except PermissionError as e:
            raise HTTPException(403,str(e)) from e
        if not item:
            raise HTTPException(404,"Case not found.")
        return item

    return app
