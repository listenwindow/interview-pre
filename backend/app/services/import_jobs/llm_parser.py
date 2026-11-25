import json
import logging
import re

from openai import AsyncOpenAI
from pydantic import ValidationError

from app.core.config import settings
from app.schemas.imports import ParsedDraft

logger = logging.getLogger(__name__)
MAX_LLM_CHUNK_CHARS = 6000


class LLMParserError(Exception):
    """模型调用失败或返回内容不符合题目结构时抛出。"""


def split_text(text: str, max_chars: int = MAX_LLM_CHUNK_CHARS) -> list[str]:
    """按段落优先切分，保证每块长度不超过上限且不丢字符。"""
    if max_chars < 1:
        raise ValueError("max_chars 必须大于 0")
    normalized = text.replace("\r\n", "\n").strip()
    if not normalized:
        return []

    chunks: list[str] = []
    current = ""
    for paragraph in (part.strip() for part in re.split(r"\n\s*\n", normalized)):
        if not paragraph:
            continue
        remaining = paragraph
        while remaining:
            if current:
                available = max_chars - len(current) - 2
                if len(remaining) <= available:
                    current += "\n\n" + remaining
                    remaining = ""
                    continue
                if available <= 0:
                    chunks.append(current)
                    current = ""
                    continue
                split_at = remaining.rfind("\n", 0, available + 1)
                if split_at < 1:
                    split_at = available
                piece = remaining[:split_at].rstrip()
                current += "\n\n" + piece
                chunks.append(current)
                current = ""
                remaining = remaining[split_at:].lstrip("\n")
            elif len(remaining) <= max_chars:
                current, remaining = remaining, ""
            else:
                split_at = remaining.rfind("\n", 0, max_chars + 1)
                if split_at < 1:
                    split_at = max_chars
                piece = remaining[:split_at].rstrip()
                if piece:
                    chunks.append(piece)
                remaining = remaining[split_at:].lstrip("\n")
    if current:
        chunks.append(current)
    return chunks


def _sanitize_raw_item(item: object) -> dict[str, object]:
    if not isinstance(item, dict):
        raise LLMParserError("模型返回题目字段不完整或类型不正确")
    sanitized = dict(item)
    if isinstance(sanitized.get("category_name"), str):
        sanitized["category_name"] = sanitized["category_name"].strip()[:255]
    if isinstance(sanitized.get("title"), str):
        sanitized["title"] = sanitized["title"].strip()[:500]
    sanitized["is_deleted"] = False
    return sanitized


def _parse_json_items(content: str) -> list[ParsedDraft]:
    text = content.strip()
    if text.startswith("```"):
        text = text.split("\n", 1)[1] if "\n" in text else text[3:]
        if text.rstrip().endswith("```"):
            text = text.rstrip()[:-3].rstrip()
    start, end = text.find("["), text.rfind("]")
    if start < 0 or end < start:
        raise LLMParserError("模型没有返回 JSON 题目数组")
    try:
        raw_items = json.loads(text[start : end + 1])
    except json.JSONDecodeError as exc:
        raise LLMParserError("模型返回的 JSON 格式无效") from exc
    if not isinstance(raw_items, list):
        raise LLMParserError("模型返回结果必须是 JSON 数组")
    try:
        return [ParsedDraft.model_validate(_sanitize_raw_item(item)) for item in raw_items]
    except ValidationError as exc:
        raise LLMParserError("模型返回题目字段不完整或类型不正确") from exc


async def _parse_single_chunk(client: AsyncOpenAI, chunk_text: str) -> list[ParsedDraft]:
    response = await client.chat.completions.create(
        model=settings.llm_model,
        temperature=0,
        messages=[
            {
                "role": "system",
                "content": (
                    "你负责整理用户粘贴的面试题文本。一次解析完整段落，拆出所有问答对，保留答案原意，不要补写或编造。"
                    "只输出 JSON 数组，每项固定包含 category_name、title、answer_md 三个字符串字段。"
                    "无法判断分类时 category_name 填写未分类；不要将解释文字放在 JSON 数组之外。"
                ),
            },
            {"role": "user", "content": chunk_text},
        ],
    )
    if not response.choices:
        raise LLMParserError("模型未返回解析结果")
    content = response.choices[0].message.content or ""
    return _parse_json_items(content)


async def parse_all_pasted_text(text: str) -> list[ParsedDraft]:
    """按段落自动分段调用模型解析，避免超长文本触发单次输出截断。"""
    if not settings.llm_base_url or not settings.llm_api_key or not settings.llm_model:
        raise LLMParserError("尚未配置 LLM_BASE_URL、LLM_API_KEY 和 LLM_MODEL")
    chunks = split_text(text, max_chars=MAX_LLM_CHUNK_CHARS)
    if not chunks:
        return []
    client = AsyncOpenAI(base_url=settings.llm_base_url, api_key=settings.llm_api_key, max_retries=0, timeout=120.0)
    try:
        all_items: list[ParsedDraft] = []
        for chunk in chunks:
            all_items.extend(await _parse_single_chunk(client, chunk))
        return all_items
    except LLMParserError:
        raise
    except Exception as exc:
        logger.exception("整段面试题文本解析失败")
        raise LLMParserError("模型调用失败或响应无法读取，请稍后重试") from exc
    finally:
        await client.close()
