from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import app

client = TestClient(app)


def test_health() -> None:
    resp = client.get("/api/health")
    assert resp.status_code == 200
    assert resp.api_data() == {"status": "ok"}


def test_cors_allows_configured_origin_with_credentials() -> None:
    resp = client.options(
        "/api/health",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"},
    )
    assert resp.status_code == 200
    assert resp.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert resp.headers["access-control-allow-credentials"] == "true"


def test_cors_rejects_unlisted_origin() -> None:
    resp = client.options(
        "/api/health",
        headers={"Origin": "https://unlisted.example", "Access-Control-Request-Method": "GET"},
    )
    assert resp.status_code == 400
    assert "access-control-allow-origin" not in resp.headers


def test_settings_load_environment_variables(monkeypatch) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql+asyncpg://test:pass@localhost/test")
    monkeypatch.setenv("JWT_SECRET", "test-secret")
    monkeypatch.setenv("JWT_EXPIRE_MINUTES", "60")
    monkeypatch.setenv("COOKIE_SECURE", "true")
    monkeypatch.setenv("CORS_ORIGINS", "https://app.example.com, https://admin.example.com")
    monkeypatch.setenv("LLM_BASE_URL", "https://api.example.com")
    monkeypatch.setenv("LLM_API_KEY", "test-key")
    monkeypatch.setenv("LLM_MODEL", "test-model")

    config = Settings(_env_file=None)
    assert config.database_url == "postgresql+asyncpg://test:pass@localhost/test"
    assert config.jwt_secret == "test-secret"
    assert config.jwt_expire_minutes == 60
    assert config.cookie_secure is True
    assert config.cors_origin_list == ["https://app.example.com", "https://admin.example.com"]
    assert config.llm_base_url == "https://api.example.com"
    assert config.llm_api_key == "test-key"
    assert config.llm_model == "test-model"
