"""Async engine/session. DATABASE_URL examples:
   postgresql+asyncpg://finguard:finguard@localhost:5432/finguard   (production / docker compose)
   sqlite+aiosqlite:///./finguard.db                                (default local fallback)"""
from __future__ import annotations
import hashlib, hmac, os, secrets
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from .models import Base, User

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite+aiosqlite:///./finguard.db")
engine = create_async_engine(DATABASE_URL, echo=False, pool_pre_ping=not DATABASE_URL.startswith("sqlite"))
SessionLocal = async_sessionmaker(engine, expire_on_commit=False)


def hash_password(pw: str, salt: str | None = None) -> str:
    salt = salt or secrets.token_hex(8)
    dk = hashlib.pbkdf2_hmac("sha256", pw.encode(), salt.encode(), 120_000).hex()
    return f"pbkdf2${salt}${dk}"


def verify_password(pw: str, stored: str) -> bool:
    try:
        _, salt, _ = stored.split("$")
    except ValueError:
        return False
    return hmac.compare_digest(hash_password(pw, salt), stored)


async def get_session():
    async with SessionLocal() as s:
        yield s


async def init_db() -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    async with SessionLocal() as s:
        if (await s.execute(select(User).limit(1))).first() is None:
            s.add_all([
                User(username="analyst", full_name="Demo Analyst", role="analyst", password_hash=hash_password("analyst123")),
                User(username="admin", full_name="Demo Admin", role="admin", password_hash=hash_password("admin123")),
            ])
            await s.commit()
