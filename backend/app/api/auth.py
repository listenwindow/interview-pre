from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.api import EnvelopeRoute
from app.core.config import settings
from app.core.security import create_access_token_with_expiry, hash_password, verify_password
from app.db.session import get_db
from app.models.user import User

router = APIRouter(route_class=EnvelopeRoute, prefix="/api/auth", tags=["auth"])


class LoginRequest(BaseModel):
    username: str
    password: str


class PasswordChange(BaseModel):
    old_password: str
    new_password: str = Field(min_length=8)


class UserResponse(BaseModel):
    id: int
    username: str
    role: str
    is_active: bool

    model_config = {"from_attributes": True}


class LoginResponse(UserResponse):
    access_token: str
    token_type: str = "bearer"
    expires_at: str


@router.post("/login", response_model=LoginResponse)
async def login(data: LoginRequest, response: Response, db: Annotated[AsyncSession, Depends(get_db)]) -> LoginResponse:
    user = await db.scalar(select(User).where(User.username == data.username))
    if user is None:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="账号不存在")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="账号已被停用，请联系管理员")
    if not verify_password(data.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="密码错误")
    token, expires_at = create_access_token_with_expiry(user.id, user.token_version)
    response.set_cookie(
        "access_token",
        token,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        max_age=settings.jwt_expire_minutes * 60,
        path="/",
    )
    return LoginResponse(
        id=user.id,
        username=user.username,
        role=user.role,
        is_active=user.is_active,
        access_token=token,
        expires_at=expires_at.isoformat(),
    )


@router.post("/logout", status_code=status.HTTP_204_NO_CONTENT)
async def logout(response: Response) -> None:
    response.delete_cookie("access_token", path="/", secure=settings.cookie_secure, httponly=True, samesite="lax")


@router.get("/me", response_model=UserResponse)
async def me(current_user: Annotated[User, Depends(get_current_user)]) -> User:
    return current_user


@router.post("/change-password", status_code=status.HTTP_204_NO_CONTENT)
async def change_password(
    data: PasswordChange,
    response: Response,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> None:
    if not verify_password(data.old_password, current_user.password_hash):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Current password is incorrect")
    current_user.password_hash = hash_password(data.new_password)
    current_user.token_version += 1
    await db.commit()
    response.delete_cookie("access_token", path="/", secure=settings.cookie_secure, httponly=True, samesite="lax")
