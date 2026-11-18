# S14 公共题导入个人库 API（深拷贝）

日期：2026-11-19 ｜ 状态：已完成

## 操作

`POST /api/my/questions/import`（body `{public_question_ids, target_category_id?}`），位于 `my_bank.py`。

## 原理

- 校验公共题 id 全部存在，否则 404；请求内去重。
- 未指定目标分类时按第一道公共题的公共分类名在本人个人库查找同名分类，没有则新建。
- 深拷贝 title/answer_md，追加到目标分类末尾，记录 `source_public_id`、`source_version`。
- 已导入过的公共题（本人任意分类下存在 `source_public_id`）跳过，返回 `skipped_public_question_ids`。
- 导入后公共题编辑经 S07 传播服务自动覆盖副本（测试中联动验证）。

## 验证

`test_my_bank.py::test_import_public_questions_deep_copy_skip_and_propagation`：
自动建同名分类、深拷贝字段与版本、重复导入跳过、非法 id 404、指定分类追加、公共题编辑后副本被覆盖且 `source_version=2`。