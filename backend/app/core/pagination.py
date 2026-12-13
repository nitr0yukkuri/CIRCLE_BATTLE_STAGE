from typing import Annotated

from fastapi import Query
from pydantic import BaseModel, ConfigDict

class PaginationParams(BaseModel):
    model_config = ConfigDict(frozen=True)

    limit: Annotated[int, Query(ge=1, le=100)] = 20
    cursor: Annotated[str | None, Query(min_length=1, max_length=512)] = None

class CursorPage[T](BaseModel):
    items: list[T]
    next_cursor: str | None = None
