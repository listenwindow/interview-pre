# 批量粘贴导入（管理员使用）

这里说明面试题的简化导入方式：不传文件、不拆块。管理员粘贴文本后，模型返回题目草稿；前端负责预览、编辑、标记删除，确认后再写入公共题库。

## 页面流程

1. 粘贴整段包含多个问答对的文本。
2. 前端请求 `POST /api/admin/imports/parse`。
3. 后端把整段文本一次交给配置的小模型，返回 `items` 草稿数组；本步骤不写数据库。
4. 前端将 `items` 保存在本地页面状态。管理员可以编辑分类、标题、答案，也可以软删除题目（设置 `is_deleted: true`）。
5. 前端可调用 `POST /api/admin/imports/preview` 获取和现有公共题的标题相似提示；相似项只显示提示，不阻止导入。
6. 管理员确认时，前端将最终编辑过的 `items` 发送到 `POST /api/admin/imports/commit`。后端过滤软删除项，按分类复用或新建分类，按顺序追加公共题。

解析/预览时关闭页面不会留下服务端草稿；只有调用 commit 才会写数据库。

## 接口示例

### 解析粘贴文本

`POST /api/admin/imports/parse`

```json
{"text":"Q: 什么是索引？\nA: 索引帮助数据库快速定位数据。"}
```

返回：

```json
{"items":[{"category_name":"数据库","title":"什么是索引？","answer_md":"索引帮助数据库快速定位数据。","is_deleted":false}]}
```

### 预览并获取查重提示

`POST /api/admin/imports/preview`

请求：

```json
{"items":[{"category_name":"数据库","title":"什么是索引？","answer_md":"索引帮助数据库快速定位数据。","is_deleted":false}]}
```

返回项可能包含：

```json
{"category_name":"数据库","title":"什么是索引？","answer_md":"...","is_deleted":false,"possible_duplicate_of":12,"duplicate_title":"数据库索引是什么？","duplicate_score":0.88}
```

如果不是疑似重复，重复提示字段为 `null`。标题比较忽略空白和大小写，相似度达到 0.85 时提示。

### 编辑与软删除

编辑字段直接更新前端本地 `items` 数组中的 `category_name`、`title` 或 `answer_md`；无需额外保存接口。删除时将该项设为 `is_deleted: true`。管理员可以在 commit 前撤销删除。

### 确认入库

`POST /api/admin/imports/commit`

```json
{"items":[{"category_name":"数据库","title":"什么是索引？","answer_md":"索引帮助数据库快速定位数据。","is_deleted":false}]}
```

返回 `{"imported_count":1}`。软删除项不会入库；若没有有效题目，接口返回 422。

## 模型配置与限制

后端读取 `.env` 的 `LLM_BASE_URL`、`LLM_API_KEY`、`LLM_MODEL`。模型需兼容 OpenAI Chat Completions 格式；代码不绑定某个模型厂商或型号。单次粘贴最多 200000 字符，单次 commit 最多 1000 道题。
