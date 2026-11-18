# S09 执行记录：粘贴文本、模型解析与预览

按管理员重新梳理后的流程，将批量导入收敛为“粘贴整段面试题文本 → 小模型解析 → 前端预览/编辑 → 管理员确认入库”。不再上传文件、按 6000 字符切块、后台轮询或逐块失败重试。

- `backend/app/schemas/imports.py`：定义粘贴文本请求、题目草稿和预览响应。
- `backend/app/services/import_jobs/llm_parser.py`：一次调用 OpenAI 兼容小模型解析整段文本，要求只返回 JSON 数组，并校验题目字段。
- `backend/app/api/imports.py`：`POST /api/admin/imports/parse` 返回草稿，不写数据库；`POST /api/admin/imports/commit` 仅在管理员确认后写入公共题库。
- `backend/app/services/import_jobs/jobs.py`：确认入库时复用或创建分类，按分类现有最大排序值依次追加题目。
- 单次粘贴限制 200000 字符、一次最多确认 1000 道题；解析失败不写题库。
- 接口调用示例与前端流程见 `docs/BULK_IMPORT.md`。

## 验证状态

- 已将导入测试改为 mock 模型，覆盖预览不落库、模型错误、确认后分类/题目顺序、权限、空内容和超限输入。
- 尚需重新运行全套 pytest；配置实际小模型后还需手动做一次端到端冒烟。
