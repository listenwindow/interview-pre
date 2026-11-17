# 面试题库系统（Interview-pre）

个人与公共面试题库管理平台：公共题库由管理员维护，用户可建立自己的私有题库、收藏常看、拖拽排序，并在题目详情页与 AI 助手就题目进行多轮对话；用户可向公共题库投稿，经管理员审核后入库。

## 三端结构

| 目录 | 说明 | 技术栈 |
|---|---|---|
| [backend/](backend/) | API 服务（含 AI 代理、导入解析） | Python 3.12 + FastAPI + SQLAlchemy 2.0 (async) + Alembic |
| [web/](web/) | 用户端 SPA（移动优先） | Vite + React 18 + TypeScript + Tailwind CSS |
| [admin/](admin/) | 管理端 SPA（PC） | Vite + React 18 + TypeScript + Ant Design |
| [docs/](docs/) | 文档（实施计划归档于此） | — |

完整的分步实施计划见 [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md)（根目录同名文件为执行副本）。

## 本地开发启动（占位，随步骤推进补全）

1. **数据库**（Postgres 16，Docker）：

   ```bash
   docker compose up -d
   ```

   连接信息：`localhost:5433`（本机 5432 已被系统安装的 PostgreSQL 服务占用，故映射到 5433），库 `interview_prep`，用户 `interview` / `interview_dev_pass`
   （对应 DATABASE_URL：`postgresql+asyncpg://interview:interview_dev_pass@localhost:5433/interview_prep`）

2. **后端**：依赖安装、环境变量、迁移与启动 —— 见 S02/S03 步骤落地后补充。

3. **用户端 / 管理端**：`npm install && npm run dev` —— 见 S18/S26 步骤落地后补充。

## 环境变量

后端读取 `.env`（不入库，模板见 `backend/.env.example`，S02 创建）。生产环境注意 `COOKIE_SECURE=true`、`CORS_ORIGINS` 白名单与子域名约束。
