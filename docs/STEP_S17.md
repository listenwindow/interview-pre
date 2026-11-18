# S17 LLM 客户端封装 + AI 对话 SSE 接口

日期：2026-11-19 ｜ 状态：已实现（mock 测试通过，待真实模型流式验证）

## 操作

- `POST /api/ai/chat`（body `{user_question_id, message}`，SSE 响应）、`GET /api/ai/conversations/{user_question_id}/messages`，位于 `backend/app/api/ai.py`。
- LLM 配置读 `LLM_BASE_URL / LLM_API_KEY / LLM_MODEL`（OpenAI 兼容，`openai` SDK `AsyncOpenAI`）。

## 原理

- 校验题目属于当前用户（他人题目 404）；每题一个会话（`ai_conversations` 唯一约束），不存在则创建。
- system 消息注入题干与参考答案，携带全部历史消息 + 本次输入调用模型。
- SSE 逐块回传 `data: {"delta":"..."}`，结束 `data: [DONE]`；user 消息在流开始前落库，assistant 全文在流结束后落库。
- 流式生成器内使用独立 `SessionLocal` 会话落库：FastAPI 的请求级依赖会话在响应返回后即关闭，不能在流内复用。
- 未配置 LLM 返回 503；上游异常回传 `data: {"error":"..."}` 事件并记录日志。

## 验证

`backend/tests/test_ai.py`（mock LLM）：
- SSE 事件格式与 `[DONE]`、user/assistant 消息落库、多轮历史正确传给模型。
- 他人题目 404、未登录 401、未配置 503、上游错误事件且不落 assistant 消息。

## 遗留

- 验收标准中的「真实 key 手动流式测试」未执行：需在 `backend/.env` 配置 `LLM_*` 后从用户端详情页（S24）或直接 curl 验证。