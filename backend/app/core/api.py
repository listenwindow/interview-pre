"""统一 RESTful 响应规范。

约定：
- HTTP 状态码表达协议层结果（200/201/204/400/401/403/404/409/422/500）。
- 响应体统一包裹为 {code, message, data}；错误时附带 errors，列表附带 meta。
- code 为业务码：成功固定 200，失败按 HTTP 状态映射为 40000/40100/...
"""

from __future__ import annotations

import json
import logging
import math
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from fastapi.routing import APIRoute
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger(__name__)

SUCCESS_CODE = 200
SUCCESS_MESSAGE = "success"

# 内部标记：响应已是信封结构，交给路由包装器原样放行，避免二次包裹。
ENVELOPE_FLAG_HEADER = "x-api-envelope"

# HTTP 状态码 -> 业务码，前端可据此做细分处理，无需解析文案。
HTTP_STATUS_TO_CODE: dict[int, int] = {
    400: 40000,
    401: 40100,
    403: 40300,
    404: 40400,
    405: 40500,
    409: 40900,
    415: 41500,
    422: 42200,
    429: 42900,
    500: 50000,
}

# 框架默认的英文提示替换为可直接展示给用户的中文文案。
DEFAULT_MESSAGES: dict[str, str] = {
    "Not Found": "请求的资源不存在",
    "Method Not Allowed": "请求方法不被允许",
    "Unauthorized": "登录状态已失效，请重新登录",
    "Forbidden": "没有权限执行该操作",
    "Internal Server Error": "服务器内部错误",
}


def success_payload(data: Any, meta: dict[str, Any] | None = None) -> dict[str, Any]:
    payload: dict[str, Any] = {"code": SUCCESS_CODE, "message": SUCCESS_MESSAGE, "data": data}
    if meta is not None:
        payload["meta"] = meta
    return payload


def error_payload(code: int, message: str, errors: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    payload: dict[str, Any] = {"code": code, "message": message, "data": None}
    if errors:
        payload["errors"] = errors
    return payload


def envelope_response(
    data: Any,
    *,
    meta: dict[str, Any] | None = None,
    status_code: int = 200,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    """显式返回信封结构；带内部标记，路由包装器不会再包一层。"""
    merged = dict(headers or {})
    merged[ENVELOPE_FLAG_HEADER] = "1"
    return JSONResponse(success_payload(data, meta), status_code=status_code, headers=merged)


def paginated_response(
    data: list[Any],
    *,
    total: int,
    page: int,
    per_page: int,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    last_page = max(1, math.ceil(total / per_page)) if per_page > 0 else 1
    meta = {"currentPage": page, "perPage": per_page, "total": total, "lastPage": last_page}
    return envelope_response(data, meta=meta, headers=headers)


class EnvelopeRoute(APIRoute):
    """把路由返回的 JSON 自动包裹成统一信封，204 与非 JSON（如 SSE）保持原样。"""

    def get_route_handler(self):  # type: ignore[override]
        original = super().get_route_handler()

        async def handler(request: Request) -> Response:
            response = await original(request)

            # 已经是信封结构（分页等显式构造），去掉内部标记后原样返回。
            if response.headers.get(ENVELOPE_FLAG_HEADER) == "1":
                headers = {
                    key: value
                    for key, value in response.headers.items()
                    if key.lower() != ENVELOPE_FLAG_HEADER
                }
                return Response(
                    content=response.body,
                    status_code=response.status_code,
                    headers=headers,
                    media_type="application/json",
                )

            if response.status_code == 204:
                return response

            content_type = response.headers.get("content-type", "")
            if "application/json" not in content_type:
                return response

            raw = getattr(response, "body", b"")
            try:
                payload = json.loads(raw) if raw else None
            except (TypeError, ValueError):
                return response

            headers = {
                key: value
                for key, value in response.headers.items()
                if key.lower() not in {"content-length", "content-type"}
            }
            body = json.dumps(success_payload(payload), ensure_ascii=False).encode("utf-8")
            return Response(
                content=body,
                status_code=response.status_code,
                headers=headers,
                media_type="application/json",
            )

        return handler


async def http_exception_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    code = HTTP_STATUS_TO_CODE.get(exc.status_code, exc.status_code * 100)
    message = exc.detail if isinstance(exc.detail, str) else DEFAULT_MESSAGES.get(str(exc.detail), "请求失败")
    message = DEFAULT_MESSAGES.get(message, message)
    return JSONResponse(
        error_payload(code, message),
        status_code=exc.status_code,
        headers=getattr(exc, "headers", None),
    )


async def validation_exception_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    errors: list[dict[str, Any]] = []
    for item in exc.errors():
        location = [
            str(part) for part in item.get("loc", ()) if part not in ("body", "query", "path", "header")
        ]
        errors.append({"field": ".".join(location) or "body", "reason": item.get("msg", "参数不合法")})
    return JSONResponse(error_payload(42200, "参数校验失败", errors), status_code=422)


async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled error on %s %s", request.method, request.url.path)
    return JSONResponse(error_payload(50000, "服务器内部错误"), status_code=500)


def install_response_conventions(app: FastAPI) -> None:
    """注册统一异常处理；成功响应由 EnvelopeRoute 包裹。"""
    app.add_exception_handler(StarletteHTTPException, http_exception_handler)  # type: ignore[arg-type]
    app.add_exception_handler(RequestValidationError, validation_exception_handler)  # type: ignore[arg-type]
    app.add_exception_handler(Exception, unhandled_exception_handler)  # type: ignore[arg-type]
