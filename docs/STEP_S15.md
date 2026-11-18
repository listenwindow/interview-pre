# S15 用户投稿 API + 我的投稿列表

日期：2026-11-19 ｜ 状态：已完成

## 操作

- `POST /api/review-requests`、`GET /api/review-requests/mine`，位于 `backend/app/api/review_requests.py`。

## 原理

- `new_question`：必填 `suggested_category_id`，禁止携带 `target_question_id`；`edit_question`：必填 `target_question_id`，禁止携带 `suggested_category_id`；违反返回 422。
- 分类/目标公共题不存在返回 404。
- pending 查重：修改投稿按「同一用户 + 同一目标公共题」只允许一条 pending（409）；新题投稿按「分类 + 标题」去重。
- `mine` 仅返回本人投稿，按创建时间倒序。

## 验证

`backend/tests/test_reviews.py`：
- `test_submit_new_question_validation_and_duplicate`：必填校验、重复 pending 409、分类不存在 404。
- `test_submit_edit_question_and_mine_isolation`：修改投稿校验、同目标重复 409、他人看不到我的投稿、普通用户访问管理端审核列表 403。