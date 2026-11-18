from app.services.import_jobs.heuristic import parse_chunks, parse_questions, split_text

__all__ = ["parse_chunks", "parse_questions", "split_text"]


def split_text(text: str, max_chars: int = MAX_CHUNK_CHARS) -> list[str]:
    """按空行分段并限制块大小；过长段落在换行处优先拆分。"""
    if max_chars < 1:
        raise ValueError("max_chars 必须大于 0")
    paragraphs = [part.strip() for part in re.split(r"\n\s*\n", text.replace("\r\n", "\n")) if part.strip()]
    chunks: list[str] = []
    current = ""

    for paragraph in paragraphs:
        remaining = paragraph
        while remaining:
            if current:
                available = max_chars - len(current) - 2
                if available <= 0:
                    chunks.append(current)
                    current = ""
                    continue
                if len(remaining) <= available:
                    current = f"{current}\n\n{remaining}"
                    remaining = ""
                    continue
                split_at = remaining.rfind("\n", 0, available + 1)
                if split_at <= 0:
                    split_at = available
                current += "\n\n" + remaining[:split_at].strip()
                remaining = remaining[split_at:].strip()
                chunks.append(current)
                current = ""
            else:
                if len(remaining) <= max_chars:
                    current = remaining
                    remaining = ""
                else:
                    split_at = remaining.rfind("\n", 0, max_chars + 1)
                    if split_at <= 0:
                        split_at = max_chars
                    piece = remaining[:split_at].strip()
                    if piece:
                        chunks.append(piece)
                    remaining = remaining[split_at:].strip()
    if current:
        chunks.append(current)
    return chunks


def parse_questions(text: str) -> list[dict[str, str]]:
    """识别 Q/A、问/答、数字编号及 Markdown 标题格式。"""
    lines = [line.rstrip() for line in text.splitlines()]
    if not any(line.strip() for line in lines):
        return []

    category = "未分类"
    question: str | None = None
    answer_lines: list[str] = []
    marker_items: list[dict[str, str]] = []
    for line in lines:
        stripped = line.strip()
        question_match = re.match(r"^(?:Q|问)\s*[:：]\s*(.+)$", stripped, re.IGNORECASE)
        answer_match = re.match(r"^(?:A|答)\s*[:：]\s*(.*)$", stripped, re.IGNORECASE)
        if question_match:
            if question and answer_lines and "\n".join(answer_lines).strip():
                marker_items.append({"category_name": category, "title": question, "answer_md": "\n".join(answer_lines).strip()})
            question, answer_lines = question_match.group(1).strip(), []
        elif answer_match and question is not None:
            answer_lines.append(answer_match.group(1))
        elif question is not None:
            answer_lines.append(line)
    if question and answer_lines and "\n".join(answer_lines).strip():
        marker_items.append({"category_name": category, "title": question, "answer_md": "\n".join(answer_lines).strip()})
    if marker_items:
        return marker_items

    numbered: list[dict[str, str]] = []
    question, answer_lines = None, []
    for line in lines:
        match = re.match(r"^\s*\d+[.、)]\s*(.+)$", line)
        if match:
            if question and "\n".join(answer_lines).strip():
                numbered.append({"category_name": category, "title": question, "answer_md": "\n".join(answer_lines).strip()})
            question, answer_lines = match.group(1).strip(), []
        elif question is not None:
            answer_lines.append(line)
    if question and "\n".join(answer_lines).strip():
        numbered.append({"category_name": category, "title": question, "answer_md": "\n".join(answer_lines).strip()})
    if numbered:
        return numbered

    markdown_items: list[dict[str, str]] = []
    category, question, answer_lines = "未分类", None, []
    for line in lines:
        heading = re.match(r"^\s*(#{1,6})\s+(.+?)\s*#*\s*$", line)
        if heading:
            level, title = len(heading.group(1)), heading.group(2).strip()
            if level == 1 and question is None:
                category = title
                continue
            if question and "\n".join(answer_lines).strip():
                markdown_items.append({"category_name": category, "title": question, "answer_md": "\n".join(answer_lines).strip()})
            if level == 1:
                category, question, answer_lines = title, None, []
            else:
                question, answer_lines = title, []
        elif question is not None:
            answer_lines.append(line)
    if question and "\n".join(answer_lines).strip():
        markdown_items.append({"category_name": category, "title": question, "answer_md": "\n".join(answer_lines).strip()})
    return markdown_items


def parse_chunks(chunks: Iterable[str]) -> list[list[dict[str, str]]]:
    """按顺序解析每块；空结果代表需要 LLM 兜底。"""
    return [parse_questions(chunk) for chunk in chunks]
