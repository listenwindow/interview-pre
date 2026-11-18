# S16 管理端审核 API

日期：2026-11-19 ｜ 状态：已完成

## 操作

- `GET /api/admin/review-requests?status=`（pending/approved/rejected/all）、`POST .../{id}/approve`、`POST .../{id}/reject`（body `{admin_note}`），位于 `backend/app/api/admin_reviews.py`，全部 `require_admin`。

## 原理

- 列表联表返回申请人用户名。
- approve：`new_question` 写入公共题（指定分类末尾排序）；`edit_question` 更新目标公共题并调用 S07 `on_public_question_updated`（version+1 并批量覆盖个人副本），同一事务提交。
- reject：必填非空 `admin_note`（空白 422）。
- 幂等保护：已处理（非 pending）的申请再操作返回 409；目标分类/题目已删除时 approve 返回 409。

## 验证

`test_reviews.py`：
- `test_admin_approve_new_question`：通过后公共库末尾出现新题、重复 approve 409。
- `test_admin_approve_edit_propagates_and_reject`：通过后公共题 version=2 且个人副本同步覆盖；驳回必填备注、驳回后公共库无变化、已处理再操作 409、status 过滤正确。