from datetime import datetime
import secrets
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_admin
from app.core.api import EnvelopeRoute, paginated_response
from app.core.security import hash_password
from app.db.session import get_db
from app.models.ai import AiConversation
from app.models.review import ReviewRequest
from app.models.user import User
from app.models.user_bank import StarredQuestion, UserCategory, UserQuestion

router = APIRouter(route_class=EnvelopeRoute, prefix="/api/admin/users", tags=["admin-users"])


# 响应模型明确白名单字段，避免将密码哈希等内部信息返回给前端。
class UserCreate(BaseModel):
    username: str = Field(min_length=1, max_length=100)


class UserUpdate(BaseModel):
    is_active: bool


class UserResponse(BaseModel):
    id: int
    username: str
    role: str
    is_active: bool
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class UserCreated(UserResponse):
    initial_password: str


class PasswordReset(BaseModel):
    user_id: int
    username: str
    initial_password: str


class PasswordSet(BaseModel):
    new_password: str = Field(min_length=8, max_length=128)


@router.get("", response_model=None)
async def list_users(
    _admin: Annotated[User, Depends(require_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
    page: Annotated[int, Query(ge=1)] = 1,
    per_page: Annotated[int | None, Query(ge=1, le=200)] = None,
) -> Response:
    """用户列表。默认返回全量（兼容旧前端），显式传 page/per_page 时分页。"""
    total = int(await db.scalar(select(func.count()).select_from(User)) or 0)
    size = per_page or max(total, 1)
    query = select(User).order_by(User.id)
    if per_page is not None or page > 1:
        query = query.offset((page - 1) * size).limit(size)
    rows = list((await db.scalars(query)).all())
    items = [UserResponse.model_validate(row).model_dump(mode="json") for row in rows]
    return paginated_response(items, total=total, page=page, per_page=size)


@router.post("", response_model=UserCreated, status_code=status.HTTP_201_CREATED)
async def create_user(
    data: UserCreate,
    response: Response,
    _admin: Annotated[User, Depends(require_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> UserCreated:
    initial_password = secrets.token_urlsafe(12)
    user = User(username=data.username, password_hash=hash_password(initial_password), role="user")
    db.add(user)
    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="用户名已存在") from exc
    await db.refresh(user)
    response.headers["Location"] = f"/api/admin/users/{user.id}"
    return UserCreated(**UserResponse.model_validate(user).model_dump(), initial_password=initial_password)


@router.post("/{user_id}/reset-password", response_model=PasswordReset)
async def reset_password(
    user_id: int,
    _admin: Annotated[User, Depends(require_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> PasswordReset:
    user = await db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    initial_password = secrets.token_urlsafe(12)
    user.password_hash = hash_password(initial_password)
    user.token_version += 1
    await db.commit()
    return PasswordReset(user_id=user.id, username=user.username, initial_password=initial_password)


@router.patch("/{user_id}/password", status_code=status.HTTP_204_NO_CONTENT)
async def set_password(
    user_id: int,
    data: PasswordSet,
    _admin: Annotated[User, Depends(require_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> None:
    user = await db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    user.password_hash = hash_password(data.new_password)
    user.token_version += 1
    await db.commit()


@router.patch("/{user_id}", response_model=UserResponse)
async def update_user(
    user_id: int,
    data: UserUpdate,
    admin: Annotated[User, Depends(require_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> User:
    user = await db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if user.id == admin.id and not data.is_active:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="不能停用当前登录的管理员账号")
    user.is_active = data.is_active
    await db.commit()
    await db.refresh(user)
    return user


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user(
    user_id: int,
    admin: Annotated[User, Depends(require_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> None:
    user = await db.get(User, user_id)
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    if user.id == admin.id:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="不能删除当前登录的管理员账号")
    if user.role == "admin":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="不能删除管理员账号")

    # 按外键依赖顺序清理该用户的关联私有数据，公共题库内容不受影响。
    await db.execute(update(ReviewRequest).where(ReviewRequest.reviewer_id == user_id).values(reviewer_id=None))
    await db.execute(delete(ReviewRequest).where(ReviewRequest.user_id == user_id))
    await db.execute(delete(AiConversation).where(AiConversation.user_id == user_id))
    await db.execute(delete(StarredQuestion).where(StarredQuestion.owner_id == user_id))
    await db.execute(delete(UserQuestion).where(UserQuestion.owner_id == user_id))
    await db.execute(delete(UserCategory).where(UserCategory.owner_id == user_id))
    await db.delete(user)
    await db.commit()
