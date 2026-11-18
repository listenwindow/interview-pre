# S09–S10 操作记录：批量导入改为整段粘贴

根据管理员重新梳理后的流程，将批量导入收敛为“粘贴整段面试题文本 → 小模型解析 → 前端预览/编辑 → 管理员确认入库”。取消文件上传、6000 字符切块、后台轮询和逐块失败重试。

## 新流程

```text
管理员粘贴整段文本
  → POST /api/admin/imports/parse
  → 模型返回题目草稿（这一步不写数据库）
  → 前端预览/修改
  → 管理员确认 POST /api/admin/imports/commit
  → 后端复用/创建分类，批量写入公共题
```

## 代码改动

- `backend/app/schemas/imports.py`：定义粘贴请求、单题草稿和解析响应。
- `backend/app/services/import_jobs/llm_parser.py`：一次调用配置的小模型解析整段文本，校验 JSON 数组及题目字段。
- `backend/app/api/imports.py`：新增 `/preview` 查重接口；commit 根据 `is_deleted` 过滤草稿。
- `backend/app/schemas/imports.py`：草稿增加 `is_deleted` 标记。
- `backend/tests/test_imports.py`：当前已重写为简化导入流程测试；S11 查重、软删除测试待补充/执行。
- `backend/app/services/import_jobs/jobs.py`：确认后按分类复用/创建公共分类，读取分类内现有最大排序值后追加题目。
- `backend/tests/test_imports.py`：mock 模型，覆盖解析预览无数据库副作用、模型错误、确认入库、排序和权限。
- `docs/BULK_IMPORT.md`：前端接入说明。

## 数据库说明

S03 建立的 `import_jobs`、`import_chunks`、`import_draft_items` 表和迁移仍保留，避免擅自删表或破坏已有数据；当前粘贴导入不写这些旧分块/草稿表。确认入库直接向公共分类与题目表写数据。

## 验证状态

测试已按新流程改写，但需用户重新运行 `python -m pytest -q` 确认。S10 还需配置实际的小模型后手动验证粘贴、预览修改、确认入库和取消预览不产生题目。
