from __future__ import annotations
from datetime import datetime, timedelta, timezone
import jwt
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from db.models import AuditLog, User
from db.session import get_session
from .config import SECRET_KEY, TOKEN_MINUTES

bearer = HTTPBearer(auto_error=False)


def create_token(user: User) -> str:
    exp = datetime.now(timezone.utc) + timedelta(minutes=TOKEN_MINUTES)
    return jwt.encode({"sub": str(user.id), "role": user.role, "exp": exp}, SECRET_KEY, algorithm="HS256")


async def current_user(cred: HTTPAuthorizationCredentials | None = Depends(bearer),
                       s: AsyncSession = Depends(get_session)) -> User:
    if not cred:
        raise HTTPException(401, "Not authenticated", headers={"WWW-Authenticate": "Bearer"})
    try:
        uid = int(jwt.decode(cred.credentials, SECRET_KEY, algorithms=["HS256"])["sub"])
    except Exception:
        raise HTTPException(401, "Invalid or expired token")
    user = (await s.execute(select(User).where(User.id == uid))).scalar_one_or_none()
    if not user:
        raise HTTPException(401, "User no longer exists")
    return user


async def audit(s: AsyncSession, user: User | None, action: str, request: Request | None = None,
                entity: str | None = None, entity_id: int | None = None, detail: dict | None = None):
    s.add(AuditLog(user_id=user.id if user else None, username=user.username if user else "anonymous", action=action,
                   entity=entity, entity_id=entity_id, detail=detail, ip=request.client.host if request and request.client else None))
