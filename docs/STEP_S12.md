# S12 个人分类/题目 CRUD API

日期：2026-11-19 ｜ 状态：已完成

## 操作

- 代码位于 `backend/app/api/my_bank.py`，路由前缀 `/api/my`，在 `app/main.py` 注册。
- 分类：`GET/POST /api/my/categories`、`PATCH/DELETE /api/my/categories/{id}`。
- 题目：`GET /api/my/questions?category_id=`、`POST /api/my/questions`、`PATCH/DELETE /api/my/questions/{id}`。

## 原理

- 所有查询强制 `owner_id = current_user.id`（JWT 取用户，不信任前端 id）；他人资源统一返回 404，避免暴露存在性。
- 个人库重名分类允许存在，响应带 `name_exists` 提示字段（同名数量 > 1）。
- 新建题目追加到分类末尾（`max(sort_order)+1`）；移动分类时重新追加到目标分类末尾。
- 删除非空分类返回 409，与 S06 公共库约定一致。

## 验证

`backend/tests/test_my_bank.py`：
- `test_my_category_crud_and_duplicate_hint`：CRUD 与重名提示。
- `test_my_bank_isolation_between_users`：双用户隔离，跨用户读/改/删均 404。
- `test_my_question_crud_move_and_nonempty_category_delete`：题目 CRUD、移动、非空分类删除 409。

全量 `pytest` 37 项通过。