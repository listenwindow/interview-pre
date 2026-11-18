from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    database_url: str = "postgresql+asyncpg://interview:interview_dev_pass@localhost:5433/interview_prep"
    jwt_secret: str = "dev-secret-change-me"
    jwt_expire_minutes: int = 720
    cookie_secure: bool = False
    cors_origins: str = "http://localhost:5173,http://localhost:5174"

    llm_base_url: str = ""
    llm_api_key: str = ""
    llm_model: str = ""

    admin_username: str = "admin"
    admin_password: str = ""

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
