"""测试基础设施。

后端所有接口统一返回 {code, message, data} 信封，测试真正关心的是 data，
因此这里给 httpx.Response 补两个只用于测试的读取方法：

- api_data()    : 解包并返回 data（兼容非信封响应）
- api_payload() : 返回原始信封，用于断言 code / message / errors / meta

契约本身由 tests/test_response_conventions.py 直接断言，避免“测试跟着实现走”。
"""

from typing import Any

import httpx


def _api_payload(self: httpx.Response) -> Any:
    return self.json()


def _api_data(self: httpx.Response) -> Any:
    payload = self.json()
    if isinstance(payload, dict) and "code" in payload and "message" in payload:
        return payload.get("data")
    return payload


httpx.Response.api_payload = _api_payload  # type: ignore[attr-defined]
httpx.Response.api_data = _api_data  # type: ignore[attr-defined]
