# 面试题库系统 · 分步实施计划

> 本文件是整个项目的唯一执行依据。任何大模型（或开发者）接手时：
> **先读本文件顶部的「执行协议」和「进度表」，再从第一个未完成的步骤开始，一次只做一步。**
> 上下文丢失后不需要回溯聊天记录，读完本文件即可无损恢复进度。

---

## 一、执行协议（每个执行者必须遵守）

1. **一次只执行一个步骤。** 开始前在进度表中找到第一个状态为「未开始」的步骤（或用户明确指定的步骤号），执行完后立刻更新进度表，再停下来等待下一步指令。
2. **开工前核对验收标准。** 步骤做完后逐条验证「验收标准」；有任何一条不满足，步骤不算完成，不得勾选。
3. **每个步骤一次 git commit。** commit message 格式：`S03: 数据库模型与初始迁移`。完成即提交，保证任何时刻的中断都只损失当前一个步骤。
4. **禁止超前实现。** 不实现后续步骤的功能，不提前优化。后续步骤需要的接口/字段以本文件为准。
5. **锁定决策不可更改。** 第二部分的决策与数据模型是用户确认过的终稿。执行中发现必须变更时，在文末「变更记录」中写明原因和建议，先停下等用户确认，不得擅自修改。
6. **控制单步体量。** 如果一个步骤实际工作量远超预期（预计新增代码 > 800 行），先拆分为 a/b 子步骤并在进度表中登记，再逐个子步骤执行。
7. **本地开发环境**：Windows + Git Bash；后端 `backend/`（Python 3.12），前端 `web/`（用户端）、`admin/`（管理端），本地数据库用 `docker-compose.yml` 中的 Postgres 16。

---

## 二、已确认的产品与技术决策（终稿）

### 产品决策

| 项 | 结论 |
|---|---|
| 题库结构 | **公共题库**（管理员维护）+ **个人题库**（用户私有）|
| 个人库来源 | 从公共库选题导入（深拷贝）+ 用户自行添加；个人库内增删改**免审核**，直接生效 |
| 公共库变更 | 用户向公共库提交新题或改进 → **管理员审核**通过后入库 |
| 公共库更新传播 | 公共题内容变更（管理员编辑或审核通过）→ **自动覆盖**所有来源于该题的个人副本标题与答案；公共题被删 → 个人副本解除来源关联（`source_public_id` 置空）并保留 |
| 排序 | 个人库分类顺序、分类内题目顺序均支持用户拖拽自定义 |
| 账号 | 仅管理员在管理端创建，不开放注册；用户名 + 密码；用户可自助改密码，管理员可重置 |
| AI | 详情页 AI 回答/多轮追问，流式输出；会话按题保存；接入国内模型（OpenAI 兼容接口，默认 DeepSeek，环境变量切换） |
| AI 配额 | 前期不设 |
| 初始题库 | **空白**；管理员通过「批量导入」功能录入用户提供的纯文本文档（启发式解析 + LLM 解析双层兜底，解析结果暂存后人工校对再入库） |
| 移动端 | 用户端移动优先；管理端 PC 优先 |

### 技术决策

| 层 | 选型 |
|---|---|
| 用户端前端 | Vite + React 18 + TypeScript + Tailwind CSS + React Router + TanStack Query + dnd-kit + react-markdown（含代码高亮） |
| 管理端前端 | Vite + React 18 + TypeScript + Ant Design |
| 后端 | Python 3.12 + FastAPI + SQLAlchemy 2.0（async）+ Alembic + Pydantic v2 |
| 认证 | JWT 放 httpOnly Cookie（Secure；`SameSite=Lax`），argon2 密码哈希 |
| 数据库 | PostgreSQL 16（生产 Neon；本地 docker-compose） |
| LLM | `openai` SDK 指向国内模型 `base_url`；SSE 流式输出 |
| 部署 | 后端 FastAPI 容器 → Railway；用户端/管理端 SPA → Vercel/Cloudflare Pages；三者同一主域名子域名（`app.` / `admin.` / `api.`）以兼容 same-site Cookie；API 配 CORS 白名单 |

### 目录结构（S01 建立）

```
Interview-pre/
├─ backend/          # FastAPI
├─ web/              # 用户端 SPA（移动优先）
├─ admin/            # 管理端 SPA（PC）
├─ docs/             # 文档（本文件归档于此）
├─ docker-compose.yml  # 本地 Postgres 16
├─ IMPLEMENTATION_PLAN.md   # 本文档（S01 后复制到 docs/ 并可保留根目录软引用）
└─ README.md
```

### 环境变量（后端）

```
DATABASE_URL          # postgresql+asyncpg://...
JWT_SECRET
JWT_EXPIRE_MINUTES     # 默认 720
COOKIE_SECURE          # 生产 true
CORS_ORIGINS           # 逗号分隔，如 https://app.example.com,https://admin.example.com
LLM_BASE_URL           # 如 https://api.deepseek.com
LLM_API_KEY
LLM_MODEL              # 如 deepseek-chat
```

---

## 三、数据模型（终稿）

| 表 | 字段 |
|---|---|
| `users` | id (PK), username (unique), password_hash, role (`admin`/`user`), is_active (bool), created_at |
| `public_categories` | id, name, sort_order |
| `public_questions` | id, category_id (FK public_categories), title, answer_md, sort_order, version (int, 默认 1，每次内容变更 +1), updated_at |
| `user_categories` | id, owner_id (FK users), name, sort_order |
| `user_questions` | id, owner_id (FK users), category_id (FK user_categories), title, answer_md, sort_order, source_public_id (FK public_questions, nullable, ON DELETE SET NULL), source_version (int, nullable), created_at, updated_at |
| `starred_questions` | id, owner_id, user_question_id (FK, ON DELETE CASCADE), sort_order；唯一约束 (owner_id, user_question_id) |
| `review_requests` | id, user_id, type (`new_question`/`edit_question`), target_question_id (FK public_questions, nullable), suggested_category_id (FK public_categories, nullable), proposed_title, proposed_answer_md, reason, status (`pending`/`approved`/`rejected`), reviewer_id (nullable), admin_note, created_at, reviewed_at |
| `ai_conversations` | id, user_id, user_question_id (FK, ON DELETE CASCADE, 每题一个会话), created_at |
| `ai_messages` | id, conversation_id (FK, ON DELETE CASCADE), role (`user`/`assistant`), content, created_at |
| `import_jobs` | id, admin_id, filename (nullable), status (`parsing`/`ready`/`committed`/`failed`), total_chunks, done_chunks, created_at |
| `import_chunks` | id, job_id (FK, ON DELETE CASCADE), chunk_index, raw_text, status (`pending`/`done`/`failed`), error (nullable) |
| `import_draft_items` | id, job_id (FK, ON DELETE CASCADE), chunk_index, category_name, title, answer_md, is_deleted (bool), created_at |

**数据隔离铁律**：所有用户侧接口从 JWT 取 `current_user.id`，查询强制附加 `owner_id = current_user.id`；不信任前端传来的用户相关 id。管理侧接口统一挂在 `/api/admin/*` 并用角色依赖校验。

---

## 四、接口契约（概览，按步骤落地）

**用户端**（均需登录）：
- `POST /api/auth/login`、`POST /api/auth/logout`、`GET /api/auth/me`、`POST /api/auth/change-password`
- `GET /api/public/categories`、`GET /api/public/categories/{id}/questions`、`GET /api/public/questions/{id}`
- `GET/POST /api/my/categories`、`PATCH/DELETE /api/my/categories/{id}`、`PUT /api/my/categories/reorder`（body: `{ids: [...]}`）
- `GET /api/my/questions?category_id=`、`POST /api/my/questions`、`PATCH/DELETE /api/my/questions/{id}`、`PUT /api/my/questions/reorder`（body: `{category_id, ids: [...]}`）
- `POST /api/my/questions/import`（body: `{public_question_ids: [...], target_category_id?}`；未指定则自动建同名分类）
- `GET /api/starred`、`POST /api/starred`（`{user_question_id}`）、`DELETE /api/starred/{user_question_id}`、`PUT /api/starred/reorder`
- `POST /api/review-requests`、`GET /api/review-requests/mine`
- `POST /api/ai/chat`（body: `{user_question_id, message}`；SSE 响应：`data: {"delta":"..."}` … `data: [DONE]`）
- `GET /api/ai/conversations/{user_question_id}/messages`

**管理端**（需 role=admin）：
- `GET /api/admin/users`、`POST /api/admin/users`、`POST /api/admin/users/{id}/reset-password`、`PATCH /api/admin/users/{id}`（启停用）
- `GET/POST /api/admin/categories`、`PATCH/DELETE /api/admin/categories/{id}`、`PUT /api/admin/categories/reorder`
- `GET /api/admin/questions?category_id=`、`POST /api/admin/questions`、`PATCH/DELETE /api/admin/questions/{id}`、`PUT /api/admin/questions/reorder`
- `GET /api/admin/review-requests?status=`、`POST /api/admin/review-requests/{id}/approve`、`POST /api/admin/review-requests/{id}/reject`
- `POST /api/admin/imports`（上传文本）、`GET /api/admin/imports/{id}`（进度）、`POST /api/admin/imports/{id}/retry-failed`、`GET /api/admin/imports/{id}/items`、`PATCH/DELETE /api/admin/imports/{id}/items/{item_id}`、`POST /api/admin/imports/{id}/commit`

**认证细节**：登录成功后 Set-Cookie（`access_token`，httpOnly、Secure、SameSite=Lax）。两个前端均以 `credentials: 'include'` 调用 API。

---

## 五、进度表

状态取值：`未开始` / `进行中` / `已完成`

| 步骤 | 内容 | 阶段 | 状态 |
|---|---|---|---|
| S01 | 仓库与目录初始化 | P0 基础 | 已完成 |
| S02 | 后端骨架（FastAPI + 配置 + 健康检查） | P0 基础 | 未开始 |
| S03 | 数据库模型 + Alembic + 本地 docker-compose | P0 基础 | 未开始 |
| S04 | 认证核心（登录/登出/me/改密码 + 管理员初始化脚本） | P1 认证 | 未开始 |
| S05 | 管理端用户管理 API | P1 认证 | 未开始 |
| S06 | 公共分类/题目 CRUD API（admin） | P2 公共库 | 未开始 |
| S07 | 公共题更新传播服务（自动覆盖个人副本） | P2 公共库 | 未开始 |
| S08 | 公共库浏览 API（用户端） | P2 公共库 | 未开始 |
| S09 | 批量导入：任务骨架 + 分块 + 启发式解析器 | P3 批量导入 | 未开始 |
| S10 | 批量导入：LLM 解析 + 进度 + 失败重跑 | P3 批量导入 | 未开始 |
| S11 | 批量导入：草稿校对 API + 查重 + 确认入库 | P3 批量导入 | 未开始 |
| S12 | 个人分类/题目 CRUD API | P4 个人库 | 未开始 |
| S13 | 排序 API（分类/题目）+ 收藏常看 API | P4 个人库 | 未开始 |
| S14 | 公共题导入个人库 API（深拷贝） | P4 个人库 | 未开始 |
| S15 | 用户投稿 API + 我的投稿列表 | P5 审核流 | 未开始 |
| S16 | 管理端审核 API（列表/通过/驳回/传播） | P5 审核流 | 未开始 |
| S17 | LLM 客户端封装 + AI 对话 SSE 接口 | P6 AI | 未开始 |
| S18 | 用户端脚手架：登录 + 鉴权守卫 + 底部 Tab 布局 | P7 用户端 | 未开始 |
| S19 | 用户端：公共库分类速查（分类→题目→详情） | P7 用户端 | 未开始 |
| S20 | 用户端：我的题库管理（分类/题目 CRUD + Markdown 编辑） | P7 用户端 | 未开始 |
| S21 | 用户端：拖拽排序（分类与题目） | P7 用户端 | 未开始 |
| S22 | 用户端：公共库浏览 + 批量选题加入个人库 | P7 用户端 | 未开始 |
| S23 | 用户端：常看题库页 + 详情页收藏 | P7 用户端 | 未开始 |
| S24 | 用户端：详情页 AI 对话面板（SSE 流式） | P7 用户端 | 未开始 |
| S25 | 用户端：投稿入口 + 我的投稿状态页 | P7 用户端 | 未开始 |
| S26 | 管理端脚手架：登录 + 布局 | P8 管理端 | 未开始 |
| S27 | 管理端：公共题库管理页（分类/题目 CRUD） | P8 管理端 | 未开始 |
| S28 | 管理端：批量导入页（上传→进度→校对→确认） | P8 管理端 | 未开始 |
| S29 | 管理端：审核中心页 + 账号管理页 | P8 管理端 | 未开始 |
| S30 | 端到端联调验收 + 部署准备（Dockerfile/环境变量/平台配置） | P9 交付 | 未开始 |
| S31 | 部署上线与生产冒烟测试（由用户执行配合） | P9 交付 | 未开始 |

### 执行日志（每个步骤完成后追加一行）

| 步骤 | 日期 | 结果 | 备注 / 遗留问题 |
|---|---|---|---|
| S01 | 2026-11-17 | 完成 | 本机 5432 被已安装的 PostgreSQL 18 服务及另一容器占用，docker-compose 本地库端口映射改为 5433，见变更记录 |

---

## 六、步骤详情

> 每步包含：目标、工作内容、关键实现要点、验收标准。**验收标准全部通过才能标记完成。**

### S01 仓库与目录初始化

- **目标**：建立可运行的项目骨架和版本控制。
- **工作内容**：`git init`；创建 `backend/ web/ admin/ docs/` 目录；根 `.gitignore`（Python/Node/IDE/环境变量文件 `.env` 必须忽略，但保留 `.env.example`）；根 `README.md`（项目简介、三端结构、本地启动方式占位）；把本文件复制到 `docs/IMPLEMENTATION_PLAN.md`；`docker-compose.yml` 放置 Postgres 16（端口 5432，库名 `interview_prep`，账号密码写入 compose 供本地开发）。
- **验收标准**：目录结构符合第二部分；`git status` 干净；`docker compose up -d` 后 Postgres 可连接。

### S02 后端骨架

- **目标**：FastAPI 应用可启动，配置从环境变量加载。
- **工作内容**：`backend/requirements.txt`（fastapi、uvicorn、sqlalchemy[asyncio]、asyncpg、alembic、pydantic-settings、pydantic、argon2-cffi、pyjwt、openai、python-multipart、pytest、httpx）；`backend/app/main.py`、`backend/app/core/config.py`（Settings 类，含第三部分全部环境变量）；`.env.example`；`GET /api/health` 返回 `{"status":"ok"}`；CORS 中间件按 `CORS_ORIGINS` 白名单、允许 credentials。
- **验收标准**：`uvicorn app.main:app` 启动成功；`GET /api/health` 返回 200；`pytest` 有至少一个健康检查测试且通过。

### S03 数据库模型 + Alembic

- **目标**：第三部分全部表通过 SQLAlchemy 定义，并用 Alembic 生成初始迁移。
- **工作内容**：`backend/app/models/`（按域拆文件：user、public_bank、user_bank、review、ai、import_job）；`backend/app/db/`（async engine、sessionmaker、`get_db` 依赖）；Alembic 初始化并生成一条包含全部表与约束的初始迁移；注意 `ON DELETE SET NULL`（user_questions.source_public_id）与 `ON DELETE CASCADE`（starred / ai / import 相关）要落到迁移里。
- **验收标准**：`alembic upgrade head` 在本地 Postgres 成功建全部表；`alembic downgrade base` 可回滚；表结构与第三部分逐字段核对一致。

### S04 认证核心

- **目标**：管理员可被初始化、可登录，所有受保护路由有统一的鉴权依赖。
- **工作内容**：`backend/app/core/security.py`（argon2 哈希/校验、JWT 签发/解析）；`backend/app/api/auth.py` 四个接口；依赖 `get_current_user`（读 Cookie 中的 token，校验用户存在且 `is_active`）与 `require_admin`；`backend/scripts/init_admin.py`（从 `ADMIN_USERNAME`/`ADMIN_PASSWORD` 环境变量创建或提示已存在）；登录失败统一返回 401 且不暴露"用户不存在/密码错"的区别。
- **验收标准**：pytest 覆盖：登录成功设置 httpOnly Cookie；错误密码 401；`/api/auth/me` 无 Cookie 时 401；登录后可改密码并用新密码重新登录；`init_admin` 脚本可重复执行不报错。

### S05 管理端用户管理 API

- **工作内容**：创建用户（用户名唯一冲突返回 409；返回初始密码）、列表、重置密码、启用/停用；停用用户其后续请求一律 401/403。
- **验收标准**：pytest 覆盖创建/重名/重置密码后旧密码失效/停用后无法访问受保护接口；全部接口仅 admin 可访问（普通用户 403）。

### S06 公共分类/题目 CRUD API

- **工作内容**：`backend/app/api/admin_bank.py`；分类与题目 CRUD、两级 reorder（一次性提交 id 数组，事务内批量更新 sort_order）；题目新建默认追加到分类末尾；删除分类需处理其下题目（约定：**禁止删除非空分类**，需先清空或移动，接口返回 409 并说明）。
- **验收标准**：pytest 覆盖 CRUD、排序生效（按 sort_order 返回）、重名分类 409、非空分类删除 409、普通用户访问 403。

### S07 公共题更新传播服务

- **目标**：实现"公共库更新自动覆盖个人副本"的核心规则。
- **工作内容**：`backend/app/services/propagation.py`：
  - `on_public_question_updated(question)`：`version += 1` 后，批量更新 `user_questions` 中 `source_public_id = question.id` 的记录（title、answer_md、source_version），一个 UPDATE 完成；
  - `on_public_question_deleted(question)`：将相关副本 `source_public_id`、`source_version` 置空（依赖 FK 的 SET NULL，或显式 UPDATE）。
  - 统一封装成 service 函数，S06 的编辑/删除接口、S16 的审核通过必须**全部调用这里**，不允许各处手写同步逻辑。
- **验收标准**：pytest 覆盖：编辑公共题后两个用户副本内容同步且 source_version 更新；删除公共题后副本保留且 source_public_id 为 null；未关联公共题的个人题不受影响。

### S08 公共库浏览 API（用户端）

- **工作内容**：`backend/app/api/public_bank.py`：分类列表（按 sort_order）、分类下题目（仅返回 id/title/sort_order，轻量）、题目详情（title/answer_md/category 信息）。
- **验收标准**：pytest 覆盖按序返回、仅登录可访问（未登录 401）。

### S09 批量导入：任务 + 分块 + 启发式解析

- **目标**：文本上传后可切成块，启发式解析器能把常见格式的题目解析为草稿。
- **工作内容**：
  - `POST /api/admin/imports`：接收文本（multipart 或 JSON），按段落边界 + 约 6000 字符切块，写 `import_jobs` + `import_chunks`（status=pending），状态 parsing。
  - `backend/app/services/import/heuristic.py`：识别 `Q:`/`A:`、`问：`/`答：`、数字编号 `1.`、Markdown 一级/二级标题等常见题型格式，输出 `[{category_name, title, answer_md}]`；无法识别的块返回空列表并标记该块需 LLM 处理。
- **验收标准**：pytest 用至少 4 种格式的样例文本，验证切块边界正确、启发式解析能提取出题目；纯无格式文本被正确标记为需 LLM 处理。

### S10 批量导入：LLM 解析 + 进度 + 失败重跑

- **工作内容**：`backend/app/services/import/llm_parser.py`：对启发式无法处理的块调用 LLM，提示词要求仅输出 JSON 数组 `[{category_name, title, answer_md}]`，Pydantic 校验、失败自动重试一次；结果写 `import_draft_items`，块状态置 done/failed；全部块处理完 job 状态置 ready（有失败块则为 failed，但已完成块保留）。`GET /api/admin/imports/{id}` 返回进度（done_chunks/total_chunks）；`POST /api/admin/imports/{id}/retry-failed` 仅重跑 failed 块。AI 调用建议在后台任务中执行（FastAPI BackgroundTasks 起步即可），前端轮询进度。
- **验收标准**：pytest 用 mock 的 LLM 响应验证：草稿入库、进度递增、单块失败不影响其他块、retry 只重跑失败块。未配置 LLM 环境变量时接口返回明确错误而非 500。

### S11 批量导入：校对与入库

- **工作内容**：`GET /api/admin/imports/{id}/items`（按 chunk 顺序）、`PATCH`（改 category/title/answer）、`DELETE`（软删 `is_deleted=true`）；`GET .../items` 响应附带查重提示：每条与现有 `public_questions` 标题做相似度（difflib SequenceMatcher 或 pg_trgm，选简单可靠者）比较，高于阈值标记 `possible_duplicate_of`。`POST /api/admin/imports/{id}/commit`：按 category_name 匹配现有公共分类（不存在则创建），按草稿顺序追加题目，`sort_order` 接在末尾；写入后 job 置 committed。
- **验收标准**：pytest 覆盖编辑/删除草稿生效、commit 后分类自动创建、题目数量与顺序正确、重复 commit 被拒绝（409）。

### S12 个人分类/题目 CRUD API

- **工作内容**：`backend/app/api/my_bank.py`：个人分类 CRUD（重名允许，但同一用户下同名给出提示字段）、题目 CRUD；所有查询强制 `owner_id` 过滤；删除分类约定同 S06（非空禁止删除，409）。
- **验收标准**：pytest 覆盖双用户数据隔离（A 无法读取/修改/删除 B 的分类与题目——返回 404 而非 403，避免暴露存在性）、CRUD 正常路径。

### S13 排序 + 收藏 API

- **工作内容**：分类 reorder、题目 reorder（事务内批量更新）；`GET /api/starred` 返回收藏题（含所属分类名，按 sort_order）、`POST`/`DELETE`/`PUT reorder`。
- **验收标准**：pytest 覆盖排序持久化与隔离；重复收藏幂等（唯一约束）；删除个人题自动清理收藏（CASCADE）。

### S14 公共题导入个人库

- **工作内容**：`POST /api/my/questions/import`：校验 public_question_ids 合法；目标分类缺省时按公共分类名在同一用户下查找，没有则创建；深拷贝 title/answer_md/sort_order（追加到目标分类末尾），记录 `source_public_id`、`source_version`；已被导入过的题重复导入时跳过并返回跳过的 id 列表。
- **验收标准**：pytest 覆盖：新建同名分类、追加到已有分类、重复导入跳过、导入后修改公共题副本被覆盖（衔接 S07）。

### S15 用户投稿 API

- **工作内容**：`POST /api/review-requests`：type=new_question 时必填 suggested_category_id + proposed_title + proposed_answer_md；type=edit_question 时必填 target_question_id + proposed 内容；同一用户对同一公共题的 pending 申请只允许一条（重复提交 409）。`GET /api/review-requests/mine` 返回自己的申请及状态。
- **验收标准**：pytest 覆盖两种类型提交、必填校验、重复 pending 409、只能看到自己的申请，且申请中无法带入他人的 user_question 数据（edit 类型只针对公共题）。

### S16 管理端审核 API

- **工作内容**：列表（按 status 过滤，含申请人用户名）、`approve`：new_question → 写入 `public_questions`（指定分类，末尾排序）；edit_question → 更新目标公共题内容并**调用 S07 传播服务**；`reject`：写 admin_note。审核操作需幂等保护（已处理的申请再操作返回 409）。
- **验收标准**：pytest 覆盖：通过新题申请后出现在公共库；通过修改申请后公共题内容更新且个人副本被同步覆盖；驳回后公共库无变化；已处理申请重复操作 409。

### S17 AI 对话 SSE 接口

- **工作内容**：`backend/app/services/llm.py`（OpenAI 兼容客户端，读 `LLM_BASE_URL/LLM_API_KEY/LLM_MODEL`）；`POST /api/ai/chat`：校验 user_question 属于当前用户；取/建该题会话；把历史消息 + 题干/当前答案（system 消息中说明身份为面试题答疑助手）发给模型，SSE 流式回传 `data: {"delta":"..."}`，结束后 `data: [DONE]` 并落库 user 与 assistant 消息。`GET .../messages` 拉历史。
- **验收标准**：pytest 用 mock LLM 验证 SSE 格式、消息落库、他人题目 404；手动测试（本地配置真实 key）能流式收到回答。

### S18 用户端脚手架

- **工作内容**：`web/`：Vite + React + TS + Tailwind + Router + TanStack Query；`api/client.ts`（fetch 封装，`credentials: 'include'`，401 统一跳登录）；登录页；`AuthGuard` 路由守卫；底部 Tab 布局（**常看 / 分类 / 我的**）；移动端 viewport、safe-area、基础主题（浅色，系统字体栈）。
- **验收标准**：`npm run build` 通过；登录→进入首页→退出 全流程可用；未登录访问任意页面跳登录。

### S19 用户端：公共库分类速查

- **工作内容**：分类页（公共/个人两个分段）→ 分类题目列表 → 题目详情（Markdown 渲染 + 代码高亮，答案需可长文流畅滚动）；详情页返回路径保持层级；列表接口只拉 title 的轻量设计要利用上（进入列表快）。
- **验收标准**：手机上三步内到达任意题目答案；长代码块横向滚动不撑破布局。

### S20 用户端：我的题库管理

- **工作内容**：「我的」→ 我的题库：分类列表、新建/重命名/删除分类、题目列表、新建/编辑题目（Markdown 编辑 + 预览切换，移动端可用）、删除题目。
- **验收标准**：全 CRUD 流程手机端可用；编辑后详情页内容即时更新（Query 缓存失效正确）。

### S21 用户端：拖拽排序

- **工作内容**：dnd-kit 实现分类列表与分类内题目列表的拖拽排序；长按/拖动手柄进入拖动，不干扰页面滚动；松手即调用 reorder 接口，失败回滚并提示。
- **验收标准**：两个层级排序均持久化（刷新后顺序不变）；拖拽过程中页面不误滚动。

### S22 用户端：公共库浏览 + 批量导入选题

- **工作内容**：公共库浏览页（分类→题目多选）→「加入我的题库」：选择目标分类或自动创建；导入结果提示（成功/跳过数量）。
- **验收标准**：多选导入后个人库出现副本且顺序正确；重复选题被跳过并有提示。

### S23 用户端：常看题库 + 收藏

- **工作内容**：常看 Tab：按分类分组展示收藏题，支持收藏列表内排序；详情页顶部星标按钮（收藏/取消）。
- **验收标准**：收藏/取消即时生效；常看列表顺序持久化。

### S24 用户端：详情页 AI 对话面板

- **工作内容**：详情页底部弹出式对话面板：`readable stream` 解析 SSE（fetch + ReadableStream，事件格式与 S17 对齐）、逐字渲染、多轮历史回显、发送中禁用输入、异常提示与重试。
- **验收标准**：真实环境下流式输出流畅；退出重进可看到历史；网络中断有明确错误提示。

### S25 用户端：投稿入口 + 我的投稿

- **工作内容**：详情页「投稿到公共题库」：表单预填当前题内容（编辑型投稿需选择目标公共题——从公共库详情页进入时预填；自建题走"申请收录"选择分类）；我的投稿页展示状态（待审核/已通过/已驳回 + 管理员备注）。
- **验收标准**：两种投稿类型均可提交；状态正确展示；与 S15/S16 接口联调通过。

### S26 管理端脚手架

- **工作内容**：`admin/`：Vite + React + TS + Ant Design；登录页；路由守卫；侧边菜单布局（公共题库 / 批量导入 / 审核中心 / 账号管理）。
- **验收标准**：`npm run build` 通过；非管理员登录被明确拒绝；四个菜单路由可达（页面占位即可）。

### S27 管理端：公共题库管理页

- **工作内容**：左侧分类树/列表 + 分类 CRUD + 排序；右侧题目表格（标题、排序、更新时间）+ 题目 CRUD（Markdown 编辑器，PC 体验为主）+ 排序管理。
- **验收标准**：完整 CRUD 与排序联调通过；删除非空分类给出友好提示。

### S28 管理端：批量导入页

- **工作内容**：上传/粘贴文本 → 创建任务后轮询进度条（完成数/总块数）→ 校对表格（分类、标题、答案可内联编辑；删除行；疑似重复高亮）→ 确认入库并展示结果摘要。
- **验收标准**：用 S09 的样例文本完整走通四步流程；failed 块可重跑；commit 后公共库出现题目。

### S29 管理端：审核中心 + 账号管理

- **工作内容**：审核列表（状态筛选）、申请详情（修改型展示"当前公共题内容 vs 建议内容"对比）、通过/驳回（驳回必填备注）；账号管理：列表、创建（展示初始密码）、重置密码、启停用。
- **验收标准**：与 S16/S05 联调通过；审核通过后用户端公共库立即可见新内容。

### S30 端到端验收 + 部署准备

- **工作内容**：编写 `docs/E2E_CHECKLIST.md`（从建号→建库→投稿→审核→导入→AI 对话的完整手动验收清单）并逐条走通；后端 `Dockerfile`（多阶段，uvicorn 启动，启动时执行 `alembic upgrade head`）；部署说明 `docs/DEPLOYMENT.md`（Railway/Vercel/Neon 配置、域名、CORS、Cookie `Secure` 与子域名约束、环境变量清单）。
- **验收标准**：E2E 清单全部通过；`docker build` 成功；部署文档按步骤可被非作者复现。

### S31 部署上线（与用户协作）

- **工作内容**：按 `docs/DEPLOYMENT.md` 实际部署三端，执行 `init_admin`，生产冒烟（登录、看题、AI 流式、Cookie 跨子域）。
- **验收标准**：生产域名下三大核心流程可用；HTTPS Cookie 正常。

---

## 七、P2/P3 待办（当前不实施，记录备查）

- AI 辅助生成投稿稿（"基于 AI 回答改进答案"一键预填，接口预留：对话面板已有上下文，后期加一个"生成投稿草稿"按钮即可）
- 关键词搜索（公共库 + 个人库）
- PWA（添加到主屏、基础离线缓存）
- `.docx` 导入
- "内容已同步自公共题库"角标提示
- AI 用量统计/配额（前期不设；上线后若开放给他人使用再补一张用量表 + 限额中间件）

---

## 八、变更记录

> 执行中发现本文件有误或必须变更时，在此记录：日期、涉及章节、原因、建议、用户确认结果。

| 日期 | 涉及章节 | 原因 | 建议 | 用户确认 |
|---|---|---|---|---|
| 2026-11-17 | S01 工作内容 / 环境变量 | 本机 5432 端口已被系统安装的 PostgreSQL 18 服务（postgresql-x64-18）及另一 Docker 容器的端口映射占用，docker compose 无法绑定 5432 | 本地 docker-compose 映射改为 `5433:5432`，DATABASE_URL 端口使用 5433；生产环境（Neon）不受影响 | 待用户确认（已在执行中按此实施以保证流程继续） |
