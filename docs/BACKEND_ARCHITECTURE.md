# 后端架构导览（前端同学版）

本文说明 `backend/` 的目录职责、关键文件和一次请求的流转过程。可把 FastAPI 路由理解为前端熟悉的 API handler，把 SQLAlchemy 模型理解为数据库表的代码定义。

## 目录地图

```text
backend/
├── app/
│   ├── main.py                 # 创建 FastAPI 应用、配置 CORS、集中注册路由
│   ├── api/                    # HTTP 接口：参数校验、权限依赖、响应
│   │   ├── auth.py             # 登录、登出、当前用户、修改密码
│   │   ├── admin_users.py      # 管理员用户管理（S05）
│   │   ├── admin_bank.py       # 公共分类/题目管理（S06）
│   │   ├── public_bank.py      # 用户端公共题库浏览（S08）
│   │   └── imports.py          # 粘贴文本解析预览、确认入库（S09/S10）
│   ├── core/                   # 全局配置与安全基础能力
│   │   ├── config.py           # 从 .env 和环境变量读取配置
│   │   └── security.py         # Argon2 密码哈希、JWT
│   ├── db/                     # 异步数据库连接和 ORM 基类
│   │   ├── base.py             # 所有 ORM 模型的共同基类
│   │   └── session.py          # 连接池、会话工厂、get_db
│   ├── models/                 # SQLAlchemy 数据表定义
│   │   ├── user.py             # users
│   │   ├── public_bank.py      # public_categories、public_questions
│   │   ├── user_bank.py        # 个人分类/题目、收藏
│   │   ├── review.py           # 投稿审核
│   │   ├── ai.py               # AI 会话/消息
│   │   └── import_job.py       # 导入任务/块/草稿
│   └── services/               # 跨路由复用的业务逻辑
│       ├── propagation.py      # 公共题更新传播到个人副本（S07）
│       └── import_jobs/        # 粘贴题目解析和确认入库服务（S09/S10）
├── alembic/                    # 数据库版本迁移
├── scripts/init_admin.py       # 初始化首位管理员
├── tests/                      # API、规则与解析测试
├── alembic.ini                 # 迁移工具配置
├── requirements.txt            # Python 依赖
└── .env.example                # 本地配置模板；实际 .env 不入库
```

## 请求如何走完一圈

以“创建公共分类”为例：

1. `app/main.py` 先把 `admin_bank.py` 的路由注册到 FastAPI。
2. HTTP 请求进入 `admin_bank.py` 对应 handler；Pydantic 模型验证 JSON 字段。
3. `Depends(require_admin)` 在 handler 执行前运行：从 Cookie 取 JWT、查询数据库用户、确认账号有效且角色为管理员。
4. `Depends(get_db)` 提供当前请求的异步 SQLAlchemy 会话。
5. handler 用 ORM 模型查询或修改 PostgreSQL，提交事务并返回结果。
6. FastAPI 按 `response_model` 序列化结果，只输出允许字段。

## 最常读的文件

- `app/main.py`：应用组装处。新增 API 模块后需要在此 `include_router`，否则接口不会对外开放。
- `app/api/admin_users.py`：S05 示例。`UserCreate` 校验输入，`Depends(require_admin)` 鉴权，`UserResponse` 过滤敏感字段；数据库只存密码哈希，创建/重置时明文密码只返回一次。
- `app/api/admin_bank.py`：S06 的公共题库增删改查与排序。更新/删除题目会委托 `services/propagation.py`，避免遗漏个人副本同步。
- `app/api/imports.py`：粘贴整段文本的模型解析预览和确认入库接口；解析时不写数据库，确认后才创建分类与题目。
- `app/api/deps.py`：身份“门卫”。`get_current_user` 校验登录身份，`require_admin` 进一步校验管理员角色。普通用户访问管理接口返回 403。
- `app/core/security.py`：Argon2 不可逆密码哈希和 JWT 签发/解码。
- `app/db/session.py`：连接池和请求级数据库会话。API 不应自行拼接 SQL 连接。
- `app/models/`：ORM 表结构；`ForeignKey` 是数据库外键，`ondelete="CASCADE"` 删除父记录时级联清理子记录。
- `app/services/propagation.py`：公共题更新同步副本；删除公共题只解除副本来源，保留副本。
- `app/services/import_jobs/llm_parser.py`：将整段粘贴内容交给配置的小模型，提取 JSON 并校验题目字段。
- `app/services/import_jobs/jobs.py`：管理员确认后，复用或创建分类，并按顺序保存公共题。
- `alembic/versions/`：数据库结构历史；改模型后要生成并审查迁移，再执行 `alembic upgrade head`。`downgrade` 会删表，勿对有数据的库随意回滚。

## 开发验证

在 `backend/` 目录运行：

```bash
.venv/Scripts/python.exe -m pytest -q
.venv/Scripts/python.exe -m alembic current
.venv/Scripts/python.exe -m alembic upgrade head
.venv/Scripts/python.exe -m uvicorn app.main:app --reload
```

分步骤记录见 `docs/STEP_Sxx.md`；当前进度以 `docs/IMPLEMENTATION_PLAN.md` 为准。
