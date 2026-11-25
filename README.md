# 面试题库系统（Interview-pre）

个人与公共面试题库管理平台：公共题库由管理员维护，用户可建立自己的私有题库、收藏常看、拖拽排序，并在题目详情页与 AI 助手就题目进行多轮对话；用户可向公共题库投稿，经管理员审核后入库。

## 三端结构

| 目录 | 说明 | 技术栈 |
|---|---|---|
| [backend/](backend/) | API 服务（含 AI 代理、导入解析） | Python 3.12 + FastAPI + SQLAlchemy 2.0 (async) + Alembic |
| [web/](web/) | 用户端 SPA（移动优先） | Vite + React 18 + TypeScript + 纯 CSS + Lucide + React Markdown |
| [admin/](admin/) | 管理端 SPA（PC） | Vite + React 18 + TypeScript + 纯 CSS + Lucide + React Markdown |
| [docs/](docs/) | 文档（实施计划归档于此） | — |

完整的分步实施计划见 [docs/IMPLEMENTATION_PLAN.md](docs/IMPLEMENTATION_PLAN.md)（根目录同名文件为执行副本）。

## 本地开发启动（占位，随步骤推进补全）

1. **数据库**（Postgres 16，Docker）：

   ```bash
   docker compose up -d
   ```

   连接信息：`localhost:5433`（本机 5432 已被系统安装的 PostgreSQL 服务占用，故映射到 5433），库 `interview_prep`，用户 `interview` / `interview_dev_pass`
   （对应 DATABASE_URL：`postgresql+asyncpg://interview:interview_dev_pass@localhost:5433/interview_prep`）

2. **后端**（推荐 Python 3.12；Git Bash 中执行）：

   ```bash
   cd backend
   python -m venv .venv
   .venv/Scripts/python.exe -m pip install -r requirements.txt
   cp .env.example .env    # 根据本机配置修改；不要提交 .env
   .venv/Scripts/python.exe -m alembic upgrade head
   # 首次创建管理员：先在 .env 中设置 ADMIN_USERNAME 与 ADMIN_PASSWORD
   .venv/Scripts/python.exe -m scripts.init_admin
   .venv/Scripts/python.exe -m pytest -q
   .venv/Scripts/python.exe -m uvicorn app.main:app --host 0.0.0.0 --reload
   ```

   启动后访问 `http://127.0.0.1:8000/api/health`，应返回 `{"status":"ok"}`。`--host 0.0.0.0` 允许局域网设备（如手机）通过本机 IP 访问。

3. **用户端**：

   ```bash
   cd web
   npm install
   npm run dev
   ```

   打开终端显示的网址（默认 `http://localhost:5173`）。已接入真实后端 API；手机与电脑在同一局域网时，可用 `http://<电脑IP>:5173` 访问（API 地址随访问主机名自适应，需后端以 `--host 0.0.0.0` 启动且 CORS 包含该来源）。

4. **管理端**：

   ```bash
   cd admin
   npm install
   npm run dev
   ```

   默认 `http://localhost:5174`，局域网访问方式同上。

## 环境变量

后端读取 `.env`（不入库，模板见 `backend/.env.example`）。生产环境注意 `COOKIE_SECURE=true`、`CORS_ORIGINS` 白名单与子域名约束。
