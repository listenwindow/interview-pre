# S13 排序 API + 收藏常看 API

日期：2026-11-19 ｜ 状态：已完成

## 操作

- 排序：`PUT /api/my/categories/reorder`（body `{ids}`）、`PUT /api/my/questions/reorder`（body `{category_id, ids}`），位于 `my_bank.py`。
- 收藏：`backend/app/api/starred.py`，`GET/POST /api/starred`、`DELETE /api/starred/{user_question_id}`、`PUT /api/starred/reorder`（body `{ids}`，ids 为收藏行 id）。

## 原理

- reorder 校验 id 集合必须恰好等于当前用户（该分类下）的全部实体，事务内批量 UPDATE `sort_order = 下标`。
- 收藏唯一约束 `(owner_id, user_question_id)` 保证幂等：重复 POST 返回既有收藏行。
- `GET /api/starred` 联表返回题目内容与所属分类名，按收藏 `sort_order` 排序。
- 删除个人题时收藏由 FK `ON DELETE CASCADE` 自动清理。

## 验证

`test_my_bank.py`：
- `test_my_reorder_persists`：两级排序持久化、非法 id 集合 400。
- `test_starred_idempotent_reorder_and_cascade`：重复收藏幂等、排序、取消 404、删题后收藏级联清空。