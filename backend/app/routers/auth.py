from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from db.models import User
from db.session import get_session, verify_password
from ..schemas import LoginIn, TokenOut, UserOut
from ..security import audit, create_token, current_user

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/login", response_model=TokenOut)
async def login(body: LoginIn, request: Request, s: AsyncSession = Depends(get_session)):
    user = (await s.execute(select(User).where(User.username == body.username))).scalar_one_or_none()
    if not user or not verify_password(body.password, user.password_hash):
        await audit(s, None, "login_failed", request, detail={"username": body.username}); await s.commit()
        raise HTTPException(401, "Incorrect username or password")
    await audit(s, user, "login", request); await s.commit()
    return TokenOut(access_token=create_token(user), user=UserOut(id=user.id, username=user.username, full_name=user.full_name, role=user.role))


@router.get("/me", response_model=UserOut)
async def me(user: User = Depends(current_user)):
    return UserOut(id=user.id, username=user.username, full_name=user.full_name, role=user.role)
