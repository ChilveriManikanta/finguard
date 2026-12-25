from __future__ import annotations
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from db.session import init_db
from .config import CORS_ORIGINS
from .routers import auth, explanation, history, meta, predict, quick
from .services.model_store import store


@asynccontextmanager
async def lifespan(_: FastAPI):
    await init_db()
    store.load()
    yield


app = FastAPI(title="FinGuard API", version="1.0.0", description="Explainable fraud detection & credit scoring", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_credentials=True, allow_methods=["*"], allow_headers=["*"])
for r in (meta.router, auth.router, predict.router, explanation.router, history.router, quick.router):
    app.include_router(r)
