from collections.abc import Sequence
from typing import Any, Protocol


class Result(Protocol):
    rowcount: int

    def fetchone(self) -> dict[str, Any] | None: ...
    def fetchall(self) -> list[dict[str, Any]]: ...


class Connection(Protocol):
    def execute(self, sql: str, params: Sequence[Any] | None = None) -> Result: ...


class DatabaseError(Exception):
    def __init__(self, sqlstate: str | None = None, *, usage_limit_exceeded: bool = False):
        self.sqlstate = sqlstate
        self.usage_limit_exceeded = usage_limit_exceeded
        super().__init__("Database operation failed")
