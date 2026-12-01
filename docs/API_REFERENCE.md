# Interview Prep 接口文档（前端对接版）

> 后端：FastAPI，本地默认 `http://localhost:8000`。交互式文档（可直接试调）：`http://localhost:8000/docs`。
> 本文档与代码同步维护；如与 `/docs` 不一致，以代码为准并请提 issue 修正本文。

## 0. 通用约定

### 0.1 鉴权

- 登录成功后，后端通过 `Set-Cookie` 写入 `access_token`（JWT，`HttpOnly`、`SameSite=Lax`、`Path=/`；生产环境 `Secure=true`）。
- **前端不需要也不应该保存 token**：所有请求带 `credentials: 'include'`（fetch）即可，浏览器自动携带 Cookie。
- 会话有效期：`JWT_EXPIRE_MINUTES`（默认 720 分钟）。
- 身份分两级：
  - **登录用户**：下表标注「登录」的接口，任何启用状态的账号均可调用。
  - **管理员**：标注「管理员」的接口，`role=admin` 才可调用。
- 账号被停用后，已有 Cookie 立即失效（下次请求 401）。

### 0.2 请求/响应格式

- 请求体一律 `Content-Type: application/json`（GET/DELETE 无 body 时不要带该头）。
- 所有 JSON 响应（成功与失败）统一包裹为信封：`code`（业务码）+ `message`（提示文案）+ `data`（业务数据）。

成功：

```json
{ "code": 200, "message": "success", "data": { "id": 1 } }
```

失败（HTTP 状态码仍返回 4xx/5xx，`code` 为业务码）：

```json
{ "code": 40100, "message": "密码错误", "data": null }
```

字段校验失败时额外带 `errors`：

```json
{
  "code": 42200,
  "message": "参数校验失败",
  "data": null,
  "errors": [{ "field": "password", "reason": "Field required" }]
}
```

列表接口额外带 `meta`（`GET /api/admin/users`、`GET /api/admin/questions` 支持 `page`/`per_page`；不传时返回全量）：

```json
{ "code": 200, "message": "success", "data": [], "meta": { "currentPage": 1, "perPage": 20, "total": 0, "lastPage": 1 } }
```

- `204` 表示成功且无响应体（前端不要 `response.json()`）。
- 判断逻辑用 HTTP 状态码 + `code`，展示用 `message`，不要解析文案做分支。
- 创建成功返回 `201` 并带 `Location` 头。

### 0.3 常见状态码

| 状态码 | 业务码 | 含义 | 前端建议处理 |
|---|---|---|---|
| 200 | 200 | 成功 | 取 `data` |
| 201 | 200 | 创建成功 | 取 `data`，可读 `Location` |
| 204 | — | 成功且无响应体 | 不解析 body |
| 400 | 40000 | 请求逻辑错误（排序列表不完整、旧密码不正确等） | 展示 `message` |
| 401 | 40100 | 未登录 / Cookie 失效 / 账号停用 / 密码错误 | 跳登录页或展示 `message` |
| 403 | 40300 | 已登录但无权限 | 提示无权限 |
| 404 | 40400 | 资源不存在或不属于当前用户 | 展示 `message` |
| 409 | 40900 | 冲突（重名、重复投稿、非空分类删除等） | 展示 `message` |
| 413 | 41300 | 粘贴文本超长 | 提示分批 |
| 422 | 42200 | 字段校验失败 | 按 `errors[].field` 定位表单 |
| 429 | 42900 | 请求过于频繁 | 稍后重试 |
| 500 | 50000 | 服务器内部错误 | 提示重试 |
| 502 | 50200 | 上游 LLM 解析失败 | 提示重试 |
| 503 | 50300 | AI 服务未配置 | 提示联系管理员 |

### 0.4 排序（sort_order）约定

- 所有列表按 `sort_order` 升序、同值按 `id` 升序返回。
- 新建条目自动排到末尾。
- reorder 接口一律提交**完整 id 列表**（数组顺序即新顺序），缺项、多项、重复 id 都会 400。

### 0.5 公共题更新传播（重要）

- 管理员修改/删除公共题、或审核通过「内容改进」投稿时，所有从该公共题导入的个人副本会**自动同步**标题与答案（个人副本的 `source_version` 更新为公共题 `version`）。
- 个人副本被用户手动编辑后仍保持同步关系（同步以公共题为准覆盖）。
- 删除公共题时，个人副本保留，但 `source_public_id` 置空（不再同步）。

---

## 1. 健康检查

### GET /api/health　（公开）

响应：`{ "code": 200, "message": "success", "data": { "status": "ok" } }`

---

## 2. 认证 `/api/auth`

### POST /api/auth/login　（公开）

请求体：

```json
{ "username": "admin", "password": "********" }
```

成功 `200`，响应体为用户信息，同时 `Set-Cookie: access_token=...`：

```json
{ "id": 1, "username": "admin", "role": "admin", "is_active": true }
```

错误：`401` 用户名/密码错误或账号停用（不区分具体原因）。

### POST /api/auth/logout　（公开）

无请求体。成功 `204`，清除 Cookie。

### GET /api/auth/me　（登录）

响应：同 login 的用户信息。用于前端启动时判断登录态。`401` 表示未登录。

### POST /api/auth/change-password　（登录，改自己的密码）

请求体：

```json
{ "old_password": "旧密码", "new_password": "新密码（至少 8 位）" }
```

成功 `204`。错误：`400` 旧密码不正确；`422` 新密码不足 8 位。

---

## 3. 用户管理 `/api/admin/users`（全部需管理员）

### GET /api/admin/users

响应：用户数组（按 id 升序）：

```json
[{ "id": 2, "username": "wxh", "role": "user", "is_active": true }]
```

### POST /api/admin/users

创建普通用户（role 固定为 user），系统生成随机初始密码。

请求体：`{ "username": "新用户名（1-100 字符）" }`

成功 `201`：

```json
{ "id": 3, "username": "wxh", "role": "user", "is_active": true, "initial_password": "随机密码" }
```

`initial_password` **只在此响应中出现一次**，前端需立即展示供复制。错误：`409` 用户名已存在。

### POST /api/admin/users/{user_id}/reset-password

重置为新的随机密码（旧密码立即失效）。无请求体。

成功 `200`：`{ "user_id": 3, "username": "wxh", "initial_password": "新随机密码" }`。错误：`404`。

### PATCH /api/admin/users/{user_id}/password　★ 新增

管理员为任意用户（含自己）**直接设置指定密码**。

请求体：

```json
{ "new_password": "至少 8 位，最多 128 位" }
```

成功 `204`。错误：`404` 用户不存在；`422` 密码长度不合法。旧密码立即失效。

### PATCH /api/admin/users/{user_id}

启用/停用账号。请求体：`{ "is_active": false }`。成功 `200` 返回用户信息。错误：`404`。

> 注意：后端不禁止停用自己，前端已做「不能停用当前登录管理员」的拦截。

---

## 4. 公共题库浏览 `/api/public`（全部需登录）

### GET /api/public/categories

响应：`[{ "id": 1, "name": "浏览器与网络", "sort_order": 0 }]`

### GET /api/public/categories/{category_id}/questions

轻量列表，**只含 id/title/sort_order，不含答案**（列表页用，进入详情再拉答案）。

响应：`[{ "id": 10, "title": "什么是闭包？", "sort_order": 0 }]`。错误：`404` 分类不存在。

### GET /api/public/questions/{question_id}

详情（扁平结构）：

```json
{
  "id": 10, "title": "什么是闭包？", "sort_order": 0,
  "answer_md": "## 答案\n...", "category_id": 1, "category_name": "JavaScript"
}
```

错误：`404`。

---

## 5. 个人题库 `/api/my`（全部需登录，数据按用户隔离）

### 5.1 分类

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | /api/my/categories | 我的分类列表 |
| POST | /api/my/categories | 新建，body `{ "name": "分类名" }`，`201` |
| PATCH | /api/my/categories/{id} | 重命名，body `{ "name": "新名" }` |
| DELETE | /api/my/categories/{id} | 删除，`204`；`409` 分类下仍有题目 |
| PUT | /api/my/categories/reorder | body `{ "ids": [全部分类 id 按新顺序] }` |

分类响应：

```json
{ "id": 5, "name": "React", "sort_order": 0, "name_exists": false }
```

`name_exists=true` 表示当前用户存在同名分类（允许同名，仅提示）。

### 5.2 题目

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | /api/my/questions?category_id=5 | 我的题目；不传 category_id 返回全部 |
| POST | /api/my/questions | 新建，`201` |
| PATCH | /api/my/questions/{id} | 编辑（可换分类） |
| DELETE | /api/my/questions/{id} | 删除，`204`；收藏该题的记录一并删除 |
| PUT | /api/my/questions/reorder | body `{ "category_id": 5, "ids": [该分类全部题目 id 按新顺序] }` |

题目请求体（POST/PATCH 相同）：

```json
{ "category_id": 5, "title": "题目标题", "answer_md": "Markdown 答案" }
```

题目响应：

```json
{
  "id": 20, "category_id": 5, "title": "...", "answer_md": "...",
  "sort_order": 0, "source_public_id": 10, "source_version": 2
}
```

`source_public_id` 非空 = 从公共题导入的副本（会随公共题更新自动同步）；为空 = 自建题。

### 5.3 从公共库导入

#### POST /api/my/questions/import

请求体：

```json
{ "public_question_ids": [10, 11], "target_category_id": 5 }
```

- `target_category_id` 可省略/null：自动创建或复用与**第一道题的公共分类同名**的个人分类。
- 去重规则：**同一用户全局**按 `source_public_id` 去重（跨分类），已导入过的公共题直接跳过。

成功 `200`：

```json
{
  "imported": [ { "id": 21, "...": "题目响应结构" } ],
  "skipped_public_question_ids": [11],
  "target_category_id": 5
}
```

错误：`404` 含不存在的公共题；`404` 目标分类不存在/不属于自己；`422` ids 为空。

---

## 6. 收藏（常看）`/api/starred`（全部需登录）

收藏只作用于**个人题目**（user_questions），公共题需先导入才能收藏。

### GET /api/starred

响应（按收藏排序）：

```json
[{
  "id": 3, "user_question_id": 20, "title": "...", "answer_md": "...",
  "category_id": 5, "category_name": "React", "sort_order": 0,
  "source_public_id": 10, "source_version": 2
}]
```

`id` 是收藏行 id（reorder 用它），`user_question_id` 是题目 id（取消收藏用它）。

### POST /api/starred

请求体：`{ "user_question_id": 20 }`。成功 `201` 返回该收藏行；**重复收藏幂等**（不报错，返回已有行）。错误：`404` 题目不存在/不属于自己。

### DELETE /api/starred/{user_question_id}

取消收藏，`204`。错误：`404` 未收藏。

### PUT /api/starred/reorder

请求体：`{ "ids": [全部收藏行 id 按新顺序] }`（注意是收藏行 `id`，不是题目 id）。成功 `200` 返回新顺序列表。

---

## 7. 用户投稿 `/api/review-requests`（需登录）

### POST /api/review-requests

两种类型，字段互斥：

```json
// 新题收录（自建题申请进入公共库）
{
  "type": "new_question",
  "suggested_category_id": 1,
  "target_question_id": null,
  "proposed_title": "标题", "proposed_answer_md": "答案", "reason": "投稿理由"
}
// 内容改进（对已有公共题提修改建议）
{
  "type": "edit_question",
  "target_question_id": 10,
  "suggested_category_id": null,
  "proposed_title": "标题", "proposed_answer_md": "修改后的完整答案", "reason": "改进点"
}
```

成功 `201` 返回投稿响应（见下）。错误：
- `422` 类型与字段不匹配（新题必须给分类且不能给目标题；改进必须给目标题且不能给分类）；
- `404` 分类/目标公共题不存在；
- `409` 已有待审核的相同投稿（新题按「分类+标题」去重；改进按「目标公共题」去重，同一用户对同一公共题只能有一条 pending 改进）。

### GET /api/review-requests/mine

我的投稿列表（按提交时间倒序）：

```json
[{
  "id": 7, "type": "edit_question", "target_question_id": 10, "suggested_category_id": null,
  "proposed_title": "...", "proposed_answer_md": "...", "reason": "...",
  "status": "pending", "admin_note": null,
  "created_at": "2026-11-19T02:25:28+00:00", "reviewed_at": null
}]
```

`status`: `pending` 待审核 / `approved` 已通过 / `rejected` 已驳回；驳回时 `admin_note` 为管理员备注。时间为 ISO 8601 字符串。

---

## 8. 管理端公共题库 `/api/admin`（全部需管理员）

### 8.1 分类

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | /api/admin/categories | 分类列表 |
| POST | /api/admin/categories | 新建，body `{ "name": "..." }`，`201`；`409` 重名 |
| PATCH | /api/admin/categories/{id} | 重命名；`409` 与其他分类重名 |
| DELETE | /api/admin/categories/{id} | `204`；`409` 分类下仍有题目 |
| PUT | /api/admin/categories/reorder | body `{ "ids": [全部分类 id] }` |

响应：`{ "id": 1, "name": "...", "sort_order": 0 }`

### 8.2 题目

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | /api/admin/questions?category_id=1 | 题目列表（含答案与 version）；不传分类返回全部 |
| POST | /api/admin/questions | 新建，`201` |
| PATCH | /api/admin/questions/{id} | 编辑；内容变化会触发个人副本同步、version+1 |
| DELETE | /api/admin/questions/{id} | `204`；个人副本保留但断开同步 |
| PUT | /api/admin/questions/reorder?category_id=1 | body `{ "ids": [该分类全部题目 id] }`（分类在 **query**） |

题目请求体：`{ "category_id": 1, "title": "...", "answer_md": "..." }`

题目响应：

```json
{ "id": 10, "category_id": 1, "title": "...", "answer_md": "...", "sort_order": 0, "version": 2 }
```

---

## 9. 管理端审核 `/api/admin/review-requests`（全部需管理员）

### GET /api/admin/review-requests?status=pending

`status` 可选：`pending`（默认）/ `approved` / `rejected` / `all`；其他值 `422`。

响应：投稿数组（比用户端多 `user_id`、`username`、`reviewer_id`）：

```json
[{
  "id": 7, "user_id": 2, "username": "wxh", "type": "edit_question",
  "target_question_id": 10, "suggested_category_id": null,
  "proposed_title": "...", "proposed_answer_md": "...", "reason": "...",
  "status": "pending", "reviewer_id": null, "admin_note": null,
  "created_at": "...", "reviewed_at": null
}]
```

### POST /api/admin/review-requests/{review_id}/approve

无请求体。通过并立即入库：
- 新题收录 → 在建议分类末尾创建公共题；
- 内容改进 → 覆盖目标公共题标题/答案，version+1，同步所有个人副本。

成功 `200` 返回更新后的投稿（status=approved）。错误：`404` 不存在；`409` 已处理 / 目标分类或题目已不存在。

### POST /api/admin/review-requests/{review_id}/reject

请求体：`{ "admin_note": "驳回原因（必填，非空）" }`。成功 `200`。错误：`422` 备注为空；`404`；`409` 已处理。

> 对照视图：改进型投稿的「当前公共题内容」用 `GET /api/public/questions/{target_question_id}` 获取。

---

## 10. 批量导入 `/api/admin/imports`（全部需管理员）

流程：parse（LLM 拆题）→ preview（查重提示）→ 前端人工校对 → commit（入库）。**服务端不保存草稿**，草稿全程由前端持有。

### POST /api/admin/imports/parse

请求体：`{ "text": "整段面试题文本（≤200000 字符）" }`

成功 `200`：

```json
{ "items": [{ "category_name": "JavaScript", "title": "...", "answer_md": "...", "is_deleted": false }] }
```

错误：`422` 空文本/未识别出题目；`413` 超长；`502` LLM 解析失败（可重试）。需要后端配置 `LLM_*` 环境变量。

### POST /api/admin/imports/preview

请求体：`{ "items": [parse 返回的草稿，可含前端修改] }`（≤1000 条）。

成功 `200`：每条草稿附加查重提示：

```json
{ "items": [{
  "category_name": "...", "title": "...", "answer_md": "...", "is_deleted": false,
  "possible_duplicate_of": 10, "duplicate_title": "已有公共题标题", "duplicate_score": 0.91
}]}
```

标题相似度 ≥0.85 才提示；无疑似重复时三个字段为 null。

### POST /api/admin/imports/commit

请求体：`{ "items": [校对后的草稿] }`。`is_deleted=true` 的条目跳过；分类不存在时自动创建。

成功 `200`：`{ "imported_count": 12 }`。错误：`422` 无有效条目 / 超 1000 条 / 条目缺分类、标题或答案。

---

## 11. AI 答疑 `/api/ai`（需登录；题目必须是自己的个人题）

### GET /api/ai/conversations/{user_question_id}/messages

历史消息（按时间升序）；无会话返回 `[]`。

```json
[{ "id": 1, "role": "user", "content": "...", "created_at": "..." }]
```

`role`: `user` / `assistant`。错误：`404` 题目不存在/不属于自己。

### POST /api/ai/chat　（SSE 流式）

请求体：`{ "user_question_id": 20, "message": "问题（≤20000 字符）" }`

响应：`Content-Type: text/event-stream`，事件格式：

```
data: {"delta": "逐字片段"}

data: {"delta": "..."}

data: [DONE]
```

- 前端用 `fetch + ReadableStream` 逐行解析 `data:` 行；`[DONE]` 表示结束。
- 出错时流内发送 `data: {"error": "AI 服务暂时不可用，请稍后重试"}` 后结束。
- 用户消息在请求时落库；助手完整回复在流结束后落库（刷新历史可见）。
- 错误：`404` 题目不归属；`503` 后端未配置 LLM（此时无流）。
- 每个「用户×题目」只有一个会话，多轮上下文自动携带。

---

## 12. 前端对接速查

- 用户端已封装：`web/src/api.ts`；管理端：`admin/src/api.ts`（均含 401 统一处理与错误消息提取）。
- 环境变量 `VITE_API_BASE_URL` 可覆盖默认 `http://localhost:8000`。
- 跨域：后端 CORS 白名单默认 `http://localhost:5173,http://localhost:5174`（`.env` 的 `CORS_ORIGINS`）。
- Cookie 与端口无关、与域名有关：本地两个前端共用 `localhost` 的 Cookie，**同一浏览器同时登录两端会互相覆盖会话**（后登录的生效）。