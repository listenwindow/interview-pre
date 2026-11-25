from datetime import datetime, timedelta, timezone

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError

from app.core.config import settings

password_hasher = PasswordHasher()
ALGORITHM = "HS256"


def hash_password(password: str) -> str:
    return password_hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return password_hasher.verify(password_hash, password)
    except (VerificationError, InvalidHashError):
        return False


def create_access_token_with_expiry(user_id: int, token_version: int = 1) -> tuple[str, datetime]:
    expires_at = datetime.now(timezone.utc) + timedelta(minutes=settings.jwt_expire_minutes)
    token = jwt.encode(
        {"sub": str(user_id), "tv": token_version, "exp": expires_at},
        settings.jwt_secret,
        algorithm=ALGORITHM,
    )
    return token, expires_at


def create_access_token(user_id: int, token_version: int = 1) -> str:
    token, _ = create_access_token_with_expiry(user_id, token_version)
    return token


def decode_access_token(token: str) -> tuple[int, int] | None:
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[ALGORITHM],
            options={"require": ["exp", "sub", "tv"]},
        )
        user_id = payload["sub"]
        token_version = payload["tv"]
        if not isinstance(user_id, str) or not user_id.isdecimal() or int(user_id) < 1:
            return None
        if isinstance(token_version, bool) or not isinstance(token_version, int) or token_version < 1:
            return None
        return int(user_id), token_version
    except (jwt.InvalidTokenError, ValueError, TypeError):
        return None
