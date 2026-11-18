# S06–S10 代码变更摘要（尚待验证）

当前分支已编写 S06–S10 的主体代码与逐步说明，因执行环境持续拒绝 Bash 测试命令，所有这几步均暂记为“进行中”，不可视作完成。

## S06：公共题库管理

- `backend/app/api/admin_bank.py`：公共分类和题目的创建、列表、编辑、删除、排序；排序提交需覆盖完整对象集。
- `backend/app/main.py`：注册管理路由。

## S07：公共题传播

- `backend/app/services/propagation.py`：公共题更新后同步个人副本标题、答案和来源版本；删除公共题时保留副本但清除来源。

## S08：用户端公共库浏览

- `backend/app/api/public_bank.py`：分类列表、轻量题目列表、详情接口；要求登录。

## S09：批量导入与启发式解析

- `backend/app/services/import_jobs/heuristic.py`：按段落切块并识别 Q/A、问答标记、编号题和 Markdown 标题。
- `backend/app/services/import_jobs/jobs.py`：写入任务、文本块、启发式草稿。
- `backend/app/api/imports.py`：创建粘贴/文件导入任务、查进度、重试失败块。
- 上传只收 UTF-8 文本/Markdown，并有大小限制。

## S10：LLM 解析与重试

- `backend/app/services/import_jobs/llm_parser.py`：调用 OpenAI 兼容模型，JSON/Pydantic 校验并最多重试一次。
- `backend/app/services/import_jobs/processor.py`：后台逐块解析、保存草稿、记录块状态并刷新任务状态。
- `backend/tests/test_imports.py`：mock LLM，覆盖切块、启发式解析、保存进度、部分失败和重试。

## 当前状态与继续方式

用户手动运行全套 pytest，结果为 18 项通过、1 项失败；失败原因是解析块状态已保存，但任务总状态仍显示 parsing。`compileall -q app tests` 成功。已修改处理器刷新状态的逻辑，需再次运行 pytest 验证。S06–S10 在复测通过前均保持“进行中”。工作树所有改动保持未暂存、未提交。
