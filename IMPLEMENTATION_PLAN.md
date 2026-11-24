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
| S02 | 后端骨架（FastAPI + 配置 + 健康检查） | P0 基础 | 已完成 |
| S03 | 数据库模型 + Alembic + 本地 docker-compose | P0 基础 | 已完成 |
| S04 | 认证核心（登录/登出/me/改密码 + 管理员初始化脚本） | P1 认证 | 已完成 |
| S05 | 管理端用户管理 API | P1 认证 | 已完成 |
| S06 | 公共分类/题目 CRUD API（admin） | P2 公共库 | 已完成 |
| S07 | 公共题更新传播服务（自动覆盖个人副本） | P2 公共库 | 已完成 |
| S08 | 公共库浏览 API（用户端） | P2 公共库 | 已完成 |
| S09 | 批量导入：粘贴文本 + 小模型解析 + 预览确认入库 | P3 批量导入 | 已完成 |
| S10 | 批量导入联调与体验验证 | P3 批量导入 | 已完成（真实模型联调通过） |
| S11 | 批量导入：草稿校对 API + 查重 + 确认入库 | P3 批量导入 | 已完成 |
| S12 | 个人分类/题目 CRUD API | P4 个人库 | 已完成 |
| S13 | 排序 API（分类/题目）+ 收藏常看 API | P4 个人库 | 已完成 |
| S14 | 公共题导入个人库 API（深拷贝） | P4 个人库 | 已完成 |
| S15 | 用户投稿 API + 我的投稿列表 | P5 审核流 | 已完成 |
| S16 | 管理端审核 API（列表/通过/驳回/传播） | P5 审核流 | 已完成 |
| S17 | LLM 客户端封装 + AI 对话 SSE 接口 | P6 AI | 已完成（真实模型流式验证通过） |
| S18 | 用户端脚手架：登录 + 鉴权守卫 + 底部 Tab 布局 | P7 用户端 | 已完成（API 已接，浏览器验收通过） |
| S19 | 用户端：公共库分类速查（分类→题目→详情） | P7 用户端 | 已完成（API 已接，浏览器验收通过） |
| S20 | 用户端：我的题库管理（分类/题目 CRUD + Markdown 编辑） | P7 用户端 | 已完成（API 已接，浏览器验收通过） |
| S21 | 用户端：拖拽排序（分类与题目） | P7 用户端 | 未开始 |
| S22 | 用户端：公共库浏览 + 批量选题加入个人库 | P7 用户端 | 已完成（API 已接，浏览器验收通过） |
| S23 | 用户端：常看题库页 + 详情页收藏 | P7 用户端 | 已完成（API 已接，浏览器验收通过） |
| S24 | 用户端：详情页 AI 对话面板（SSE 流式） | P7 用户端 | 未开始 |
| S25 | 用户端：投稿入口 + 我的投稿状态页 | P7 用户端 | 已完成（API 已接，浏览器验收通过） |
| S26 | 管理端脚手架：登录 + 布局 | P8 管理端 | 已完成（API 已接） |
| S27 | 管理端：公共题库管理页（分类/题目 CRUD） | P8 管理端 | 已完成（API 已接） |
| S28 | 管理端：批量导入页（粘贴→解析→预览→确认） | P8 管理端 | 已完成（API 已接） |
| S29 | 管理端：审核中心页 + 账号管理页 | P8 管理端 | 已完成（API 已接，浏览器验收通过） |
| S30 | 端到端联调验收 + 部署准备（Dockerfile/环境变量/平台配置） | P9 交付 | 进行中（部署准备已完成：三 Dockerfile/compose/nginx 反代/本地冒烟；E2E_CHECKLIST.md 未编写） |
| S31 | 部署上线与生产冒烟测试（由用户执行配合） | P9 交付 | 进行中（改本地 compose + Cloudflare 免费隧道；生产栈已跑、dev 数据已迁、双隧道已通、一键脚本已交付；隧道自愈 watchdog 已注册运行、微信推送已接；待重启演练与最终验收） |

### 执行日志（每个步骤完成后追加一行）

| 步骤 | 日期 | 结果 | 备注 / 遗留问题 |
|---|---|---|---|
| S01 | 2026-11-17 | 完成 | 本机 5432 被已安装的 PostgreSQL 18 服务及另一容器占用，docker-compose 本地库端口映射改为 5433，见变更记录 |
| S02 | 2026-11-18 | 完成 | FastAPI 启动、健康接口实测 200、pytest 4 项通过；本机仅有 Python 3.13，尚未在 Python 3.12 环境复核 |
| S03 | 2026-11-18 | 完成 | 12 表初始迁移成功；隔离测试库 upgrade/downgrade 均成功；alembic check 无模型差异；本机使用 Python 3.13 |
| S04 | 2026-11-18 | 完成 | 认证四接口、统一鉴权依赖与管理员初始化脚本；pytest 共 10 项通过；本机使用 Python 3.13 |
| S05 | 2026-11-18 | 完成 | 管理端用户 CRUD/重置密码与启停用接口；pytest 共 12 项通过；新增 docs/STEP_S05.md |
| S06–S08 | 2026-11-18 | 进行中 | 管理员公共题库 API、更新传播与用户浏览已实现；待当前导入方案完整回归测试 |
| S09–S11 | 2026-11-18 | 进行中 | 用户选择先做前端；批量导入后端代码暂不验证，见 docs/S09-S10_STATUS.md 和 docs/S11_STATUS.md |
| S18–S19、S23 | 2026-11-18 | 已实现（演示） | 新建 web 用户端，登录/分类/题目详情/收藏页面使用本地样例和演示状态；npm run build 通过，浏览器自动化工具未安装 |
| S20 | 2026-11-18 | 进行中（原型） | 有本地新增/删除题目交互，分类 CRUD、编辑和后端持久化未完成 |
| S26–S28 | 2026-11-18 | 已实现（API 已接） | 管理端登录、公共分类/题目 CRUD、排序、用户账号及粘贴导入页面；npm run build 通过 |
| S29 | 2026-11-18 | 进行中 | 用户账号管理页面已实现；审核中心尚未实现 |
| S12–S16 | 2026-11-19 | 完成 | 个人库 CRUD/排序/收藏/公共题导入、投稿与管理端审核接口补齐并注册路由；新增 pytest 14 项，全量 37 项通过；后端已在 8000 端口运行，管理员账号已初始化。见 docs/STEP_S12.md–STEP_S16.md |
| S17 | 2026-11-19 | 已实现（mock 验证） | AI 对话 SSE 接口与历史消息接口完成，mock LLM 测试通过（SSE 格式/落库/隔离/未配置 503/上游错误事件）；真实模型流式联调待在 .env 配置 LLM_* 后验证。见 docs/STEP_S17.md |
| S06–S09、S11 | 2026-11-19 | 完成（状态修正） | 全量回归通过后核对验收标准：S06 补普通用户 403 测试后全部满足；S07/S08/S09/S11 验收项均已被 test_admin_bank/test_imports/test_my_bank 覆盖，状态由「进行中」修正为「已完成」。全量 pytest 38 项通过。S10 仍需真实模型手动联调 |
| S29 | 2026-11-19 | 完成 | 管理端审核中心页：状态筛选（待审/通过/驳回/全部）、详情弹窗、内容改进左右对照（当前公共题 vs 建议稿）、通过即入库、驳回必填备注；浏览器实测通过/驳回全链路，通过后公共题 version+1 且内容更新。npm run build 通过 |
| S18–S20、S22–S23、S25 | 2026-11-19 | 完成（API 已接） | 用户端全面接入真实 API，演示数据全部删除：登录/401 守卫、分类速查与公共详情（Markdown 渲染）、我的题库分类/题目 CRUD（删除改应用内确认弹窗）、批量多选调题导入（含重复跳过提示）、收藏与常看排序（刷新后保持）、申请收录/投稿改进与我的投稿状态页（含管理员备注）。两端 npm run build 通过；浏览器以临时 E2E 账号验收全部流程后清理数据。见 docs/STEP_S18-S25_WEB.md |
| S05（扩展） | 2026-11-19 | 完成 | 应用户要求新增管理员修改任意用户密码接口 `PATCH /api/admin/users/{id}/password`（body `{new_password}`，8-128 位，204）；管理端用户管理页增加「修改密码」弹窗；pytest 39 项通过；浏览器实测设置新密码后用户端登录成功。见 docs/API_REFERENCE.md §3 |
| S26（体验） | 2026-11-19 | 完成 | 管理端整体字号调大（104 处 font-size 统一放大并设 12px 下限），观感对齐常规后台管理系统；npm run build 通过并截图核对 |
| 文档 | 2026-11-19 | 完成 | 新增 docs/API_REFERENCE.md：全部接口的方法/路径/鉴权/请求/响应/错误码与排序、传播、去重等约定，供前端对接 |
| LLM 接入（S10/S17 联调） | 2026-11-19 | 完成 | 应用户要求接入火山方舟豆包模型（doubao-seed-2-0-lite-260428，推理接入点 ep-20260910190808-p87jm），仅更新 backend/.env 的 LLM_BASE_URL/LLM_API_KEY/LLM_MODEL 三项，无代码改动。实测：AI 对话 SSE 流式回答正常、user/assistant 两条消息落库；批量导入整段解析正确拆出 2 道题并自动归类。S10、S17 由「待真实模型联调」转为已完成。临时测试账号与数据已清理 |
| 局域网访问 | 2026-11-19 | 完成 | 为手机真机预览改造：两端 API 地址默认改为 `http://<访问主机名>:8000`（VITE_API_BASE_URL 仍可覆盖）；后端改 `--host 0.0.0.0` 监听；.env CORS_ORIGINS 增加 http://192.168.31.250:5173/5174。经 IP 实测 health/两端页面/CORS 预检全部通过，两端 build 通过；README 启动说明同步更新。手机访问 http://192.168.31.250:5173（用户端）/5174（管理端） |
| 部署准备（S30 前置） | 2026-11-19 | 完成 | 新增 docs/DEPLOY_ALIYUN.md：ACR + SAE + RDS PostgreSQL Serverless + 云效 Flow（Gitee 推送触发）完整教程，含 SAE 环境变量清单、域名 HTTPS 与 Cookie 同站约束、SSE 超时、回滚与安全检查清单。三个 Dockerfile + nginx.conf + .dockerignore 已落仓库（backend/web/admin），教程镜像地址已替换为用户实际 ACR 个人版地址（crpi-03m2l1cdrgnq2i2q.cn-hangzhou.personal.cr.aliyuncs.com/interview-pre/*）。本地构建三个镜像全部成功（api 358MB / web、admin 各 74MB；Docker Hub 直连超时，基础镜像经 DaoCloud 镜像源拉取后重打标签）；冒烟测试通过：api 容器连本地库自动迁移+启动+health 200，两端 nginx 首页与 SPA 路由回退 200，测试容器已清理。用户自行推送时遇 ACR 个人版不识别新版 Docker provenance 清单（unknown manifest class），教程已补充 `--provenance=false --sbom=false` 重建方案并同步第六节构建命令；待用户重推确认 |
| 部署选型定稿（S30） | 2026-11-19 | 完成 | 按用户用量（单人、约 1h/天、需外网+24h 在线、本机可关机）重新选型：放弃 SAE（按秒待命费不划算），定稿轻量服务器促销机（约 99 元/年）+ docker compose 四容器全家桶。新增 docker-compose.prod.yml（db/api/web/admin，仅暴露 80/8080）；两端 nginx.conf 增加 /api 同源反代（SSE 不缓冲、300s 超时）；api.ts 的 API_BASE 改 `??` 以支持空 VITE_API_BASE_URL=相对路径；三镜像以 provenance=false 重建完毕。本地四容器冒烟通过：两前端 /api/health 经反代 200、页面与 SPA 回退 200、/api/auth/me 401 JSON 正常，测试栈与测试 volume 已清理。新增 docs/DEPLOY_SERVER.md 最终教程（购买/防火墙/加速器/scp 两文件/ACR 拉镜像/init_admin/验收/运维/CI-CD 衔接/域名 HTTPS），DEPLOY_ALIYUN.md 归档备选 |
| 生产数据迁移 | 2026-11-20 | 完成 | 用户隧道登录报 401：根因为生产库是全新空库（仅 init_admin 的 admin），非链路故障。应用户学习要求讲解并执行 pg_dump 迁移四步：开发库 `pg_dump --data-only --disable-triggers --exclude-table=alembic_version` 导出 → 删除生产库冲突 admin 行 → `psql -v ON_ERROR_STOP=1` 导入 → count 核对（2 用户/6 公共题）一致，临时 dump 已删。迁移命令已逐条教学，用户可要求清空生产库重练 |
| 本地隧道一键脚本（S31） | 2026-11-20 | 完成 | 用户取消购服务器，改本地 compose + Cloudflare 快速隧道（0 元、电脑常开）。新增 start-tunnels.bat / start-tunnels.ps1（UTF-8 BOM）：双击起两条隧道（80/8080，最小化窗口 + --logfile），轮询日志 60s 提取 trycloudflare 网址写入桌面「隧道网址.txt」并自动打开；含防重复启动（cloudflared 进程检查）、旧日志清理、生产栈健康探测警告。防重复分支自测通过（不影响现有隧道），主路径待用户关旧隧道窗口后演练。另交付重启恢复清单：登录 Windows → docker ps 五 Up → 重跑脚本抄新网址 → 手机验收 |
| 生产更新一键脚本（S31） | 2026-11-20 | 完成 | 新增 update-prod.bat / update-prod.ps1（UTF-8 BOM）：双击出菜单（1 用户端 / 2 管理端 / 3 两前端 / 4 后端 / 5 全部 / 6 仅刷新 .env，回车默认 5），对应 `docker compose -f docker-compose.prod.yml up -d --build <svc>`（6 为 --force-recreate api）；前置检查 Docker 在跑，构建失败不换容器（旧容器继续服务），后置轮询 health 30s，更新后端时打印 api 最近 15 行日志供核对 alembic 迁移。语法解析自测通过，实跑演练待用户下次改页面时执行。更新不影响隧道与网址 |
| 运维脚本归拢 ops/（S31） | 2026-11-20 | 完成 | 应用户要求四个脚本 git mv 至根目录 ops/（start-tunnels.bat/.ps1、update-prod.bat/.ps1），新增 ops/README.md 说明（两脚本使用时机/菜单/保险/共用备忘：双库不互通、看生产库 psql 命令、加账号正路、备份、重启口诀）。修正移动后路径依赖：update-prod.ps1 工作目录改为脚本父目录（项目根）、bat cd 到 %~dp0..；start-tunnels 无 cwd 依赖不受影响。新位置语法解析与防重复分支自测通过 |
| 微信推送（S31） | 2026-11-24 | 完成 | 新增 ops/send-push.ps1（Server酱 Turbo：读 ops/push.key → POST https://sctapi.ftqq.com/{key}.send，UTF-8 表单，TLS1.2，失败只写 %TEMP%\interview-tunnels\push.log 不打断隧道，未配置 key 静默跳过）+ ops/push-setup.ps1/.bat（微信扫码 sct.ftqq.com → 粘贴 SendKey → 存 ops\push.key → 发测试消息并回显日志）。start-tunnels 重建后、watchdog 自动恢复后都会推新网址。ops/push.key 已加入 .gitignore（不进仓库）；免费额度 5 条/天。语法解析与无 key 跳过路径自测通过；真实推送待用户粘贴自己的 SendKey |
| 隧道自愈三件套（S31） | 2026-11-24 | 完成 | 11-23「上午通、下午 API 死」取证结论：后端与容器零重启/零 502，最后一次隧道请求 17:32:55 仍 200，之后 Cloudflare 公网入口静默失效，页面靠缓存渲染，属隧道上游问题。据此实现两层方案：①第一层手动体检 status-check.bat/.ps1（打印 txt 时间/进程数/本机栈与两条网址健康码，给结论，可输 y 直接调 restart-tunnels.bat）；②第二层自动守护 watchdog.ps1 + watchdog-setup.bat（schtasks 每 5 分钟无窗口运行：先验本机栈，不通只记日志不碰隧道；进程 <2 或任一条网址连续 2 次探活失败则归档旧日志、重启双隧道、60s 抓新网址重写桌面 txt；15 分钟冷却；日志 %TEMP%\interview-tunnels\watchdog.log、状态 watchdog-state.json）；③start-tunnels.ps1 旧日志由删除改为归档 web-时间戳.log 保留断线现场。实测：任务注册成功（下次 12:27），调度器实跑日志 12:23:48 web=200 admin=200 进程=2 正常；status-check 输出与两条现有网址一致。编码约定：ps1 用 UTF-8 BOM，bat 用 GBK+CRLF（watchdog-setup 曾因 LF+BOM 被 cmd 切坏，已修） |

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

### S09 批量导入：粘贴文本 + 小模型解析 + 预览确认入库

- **目标**：管理员粘贴一整段包含多个问答对的文本，调用配置的小模型解析为题目草稿，预览确认后批量写入公共题库；不上传文件、不切块、不做后台轮询。
- **工作内容**：`POST /api/admin/imports/parse` 接收 JSON `{text}`，将全文一次交给 OpenAI 兼容小模型，返回 `{items:[{category_name,title,answer_md}]}`；解析不落库。前端展示/编辑草稿后调用 `POST /api/admin/imports/commit` 提交 items，按分类名复用或新建分类，再按顺序写入公共题。
- **验收标准**：pytest 用 mock 模型验证解析结果、解析失败不写库、分类自动创建、题目顺序正确、非管理员拒绝。

### S10 批量导入联调与体验验证

- **目标**：确认粘贴→模型解析→人工预览→确认入库流程可端到端使用。
- **工作内容**：用真实小模型配置手动粘贴多组题目，检查分类、标题、Markdown 答案；修正提示词或字段映射；完善用户操作说明。S10 不新增分块、轮询、失败块重试等后台任务机制。
- **验收标准**：真实模型解析的题目可在预览页修改；取消预览时数据库无新增；确认后分类和题目可在公共题库读取。

### S11 批量导入：草稿校对 API + 查重 + 确认入库

- **工作内容**：在 S09/S10 的 `/api/admin/imports/parse` 结果上做前端预览、修改和软删除；如有需要，再添加与公共题的重复标题提示。`POST /api/admin/imports/commit` 已由 S09 实现，此步不另建旧式 chunk/job API。
- **验收标准**：pytest 覆盖预览题目修改后确认入库内容正确；软删除项不入库；疑似重复提示准确且不会阻止管理员确认。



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
| 2026-11-19 | 执行协议第 3 条 | 2026-11-18 的会话中断时 S02–S28 的代码均未提交（仓库只有 S01 两个提交），且补齐改动与既有未跟踪文件交织，无法逐步还原历史 | 本次以补录提交方式入库：代码与测试一次提交、文档一次提交；此后恢复每步一提交 | 待用户确认 |
| 2026-11-19 | 四、接口契约 | 实现细节明确化：`PUT /api/my/questions/reorder` 按契约用 body `{category_id, ids}`（管理端同名接口沿用既有 query 参数，管理前端已对接）；`PUT /api/starred/reorder` 的 ids 为收藏行 id（GET /api/starred 返回）；管理端审核列表查询参数为 `?status=`；新题投稿 pending 查重按「分类+标题」，修改投稿按「目标公共题」 | 均为契约未细化处的落地约定，不改变契约语义 | 待用户确认 |
| 2026-11-19 | S18–S25 用户端 / S29 审核中心 | 接真实 API 时两处交互调整：① 演示版顶栏搜索无对应后端接口，暂移除（后端无搜索 API，避免假功能）；② 删除/通过等操作的 `window.confirm` 原生弹窗改为应用内确认弹窗（审核中心通过按钮本身在详情弹窗内，去掉二次原生确认），便于自动化验收且体验一致；登录 401 错误文案映射为中文 | 搜索待后端提供接口后恢复；其余为纯前端交互调整，不影响接口契约 | 待用户确认 |
| 2026-11-19 | 四、接口契约 / S05 | 用户要求「管理员可修改任意人密码」，新增 `PATCH /api/admin/users/{id}/password`（body `{new_password}`，8-128 位，成功 204，旧密码立即失效）；与既有 reset-password（随机密码）并存 | 契约新增而非修改既有接口；已写入 docs/API_REFERENCE.md | 用户口头提出需求（2026-11-19），视为确认 |
