# S11 执行记录：前端预览查重与草稿软删除

按当前批量粘贴导入设计，解析结果草稿保存在浏览器状态，不创建服务端临时草稿记录。S11 的职责是让前端预览中的草稿可以查重、编辑和软删除，然后把最终列表交给既有 `/api/admin/imports/commit`。

## 实现内容

- `POST /api/admin/imports/preview`：接收当前的题目草稿列表，与已有公共题标题进行相似度比较（忽略大小写和空白，阈值 0.85），返回 `possible_duplicate_of`、`duplicate_title` 和 `duplicate_score` 提示；不写数据库。
- `ParsedDraft.is_deleted`：预览中的删除仅将本地草稿标记为软删除，不立即写入数据库。
- `POST /api/admin/imports/commit`：过滤 `is_deleted=true` 项，只写入有效草稿；全部被删除时返回 422。疑似重复只提示，不阻止管理员确认。
- 题目编辑：前端直接更新本地 `items` 列表中的 `category_name/title/answer_md`，无需额外 PATCH API，因为服务器不保存解析草稿。

## 前端交互

解析后，前端把 `items` 保存在页面状态。可在本地编辑字段、将删除项设为 `is_deleted: true`。调用 `/preview` 获取查重提示并显示黄色提示；管理员最终确认时，将编辑后的 `items` 一并提交 `/commit`。确认前关闭页面或取消操作不会留下数据库草稿。

## 验证状态

测试已在 `backend/tests/test_imports.py` 补充查重预览、软删除过滤和全删拒绝用例；按用户要求暂不运行测试。
