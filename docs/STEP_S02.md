# S02 执行记录：后端骨架

> 给前端同学的阅读记录：本步骤搭起可运行的 API 服务入口、环境配置和健康检查。

## 做了什么

- 准备 `backend/requirements.txt`：列出 FastAPI、Uvicorn、数据库、配置、安全、LLM 与测试依赖。
- 编写 `backend/app/main.py`：创建 FastAPI 应用，挂载 CORS 白名单，并提供 `GET /api/health`。
- 编写 `backend/app/core/config.py`：统一读取 `.env` 和环境变量，提供数据库、JWT、Cookie、CORS 和 LLM 配置。
- 准备 `backend/.env.example`：为本地开发提供环境变量模板；真实 `.env` 不应提交。
- 添加健康检查及配置/CORS 测试，并补充根 README 中的后端启动说明。

## 怎么理解

FastAPI 是后端的 HTTP 服务框架。`main.py` 类似服务入口，浏览器/API 客户端请求 `/api/health` 时，框架将请求交给对应函数并返回 JSON。CORS 决定哪些前端网页源可以跨域访问 API；允许 Cookie 时必须明确设置允许的来源。

## 验证情况

- 健康检查返回 HTTP 200 和 `{"status":"ok"}`。
- 测试覆盖健康响应、环境变量读取、允许来源及拒绝未列入白名单的来源。
- 本机运行环境是 Python 3.13；项目目标为 Python 3.12，尚未在 3.12 环境复核。
