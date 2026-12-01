from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.admin_bank import router as admin_bank_router
from app.api.admin_reviews import router as admin_reviews_router
from app.api.admin_users import router as admin_users_router
from app.api.ai import router as ai_router
from app.api.auth import router as auth_router
from app.api.imports import router as imports_router
from app.api.my_bank import router as my_bank_router
from app.api.public_bank import router as public_bank_router
from app.api.review_requests import router as review_requests_router
from app.api.search import router as search_router
from app.api.starred import router as starred_router
from app.core.api import envelope_response, install_response_conventions
from app.core.config import settings


def create_app() -> FastAPI:
    app = FastAPI(title="Interview Prep API", version="0.1.0")

    # 统一响应信封与错误处理：成功 {code,message,data}，失败 {code,message,data,errors}。
    install_response_conventions(app)

    # 浏览器只允许配置白名单中的前端来源携带 Cookie 调用 API。
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # 集中注册各功能模块的 API 路由。
    app.include_router(auth_router)
    app.include_router(admin_users_router)
    app.include_router(admin_bank_router)
    app.include_router(public_bank_router)
    app.include_router(imports_router)
    app.include_router(my_bank_router)
    app.include_router(starred_router)
    app.include_router(review_requests_router)
    app.include_router(admin_reviews_router)
    app.include_router(ai_router)
    app.include_router(search_router)

    @app.get("/api/health")
    async def health() -> JSONResponse:
        return envelope_response({"status": "ok"})

    return app


app = create_app()
