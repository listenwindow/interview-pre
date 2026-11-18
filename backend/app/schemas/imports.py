from pydantic import BaseModel, Field


class ParsedDraft(BaseModel):
    category_name: str = Field(min_length=1, max_length=255)
    title: str = Field(min_length=1, max_length=500)
    answer_md: str
    is_deleted: bool = False


class ParsePastedTextRequest(BaseModel):
    text: str = Field(min_length=1, max_length=200_000)


class ParsePastedTextResponse(BaseModel):
    items: list[ParsedDraft]
