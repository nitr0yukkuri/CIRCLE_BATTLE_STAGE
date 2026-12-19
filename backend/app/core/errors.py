import logging
from collections.abc import Mapping
from typing import Any

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

logger = logging.getLogger("spark.api")

_STATUS_CODES = {
    401: "unauthorized",
    403: "forbidden",
    404: "not_found",
    409: "conflict",
    422: "validation_error",
    429: "rate_limited",
    503: "service_unavailable",
}

def _error_response(
    request: Request,
    *,
    status_code: int,
    code: str,
    message: str,
    details: Any = None,
    headers: Mapping[str, str] | None = None,
) -> JSONResponse:
    error: dict[str, Any] = {"code": code, "message": message}
    if details is not None:
        error["details"] = details
    if request_id := getattr(request.state, "request_id", None):
        error["request_id"] = request_id
    return JSONResponse(
        status_code=status_code,
        content={"error": error},
        headers=dict(headers) if headers else None,
    )

async def http_exception_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    message = exc.detail if isinstance(exc.detail, str) else "Request failed"
    return _error_response(
        request,
        status_code=exc.status_code,
        code=_STATUS_CODES.get(exc.status_code, "http_error"),
        message=message,
        headers=exc.headers,
    )

async def validation_exception_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    details = [
        {"location": list(error["loc"]), "message": error["msg"], "type": error["type"]}
        for error in exc.errors()
    ]
    return _error_response(
        request,
        status_code=422,
        code="validation_error",
        message="Request validation failed",
        details=details,
    )

async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.error(
        "unhandled exception request_id=%s exception_type=%s",
        getattr(request.state, "request_id", None),
        type(exc).__name__,
    )
    return _error_response(
        request,
        status_code=500,
        code="internal_error",
        message="An unexpected error occurred",
    )


async def database_exception_handler(request: Request, exc: Exception) -> JSONResponse:
    """Map constraint violations to client errors instead of a blanket 500."""
    if getattr(exc, "usage_limit_exceeded", False):
        return _error_response(
            request, status_code=503, code="database_quota_exceeded",
            message="データベースの利用上限に達しました。時間をおいて再試行してください。",
        )
    sqlstate = getattr(exc, "sqlstate", None)
    if sqlstate == "23505":
        return _error_response(request, status_code=409, code="conflict", message="The resource already exists")
    if sqlstate == "23503":
        return _error_response(request, status_code=409, code="conflict", message="The request conflicts with related data")
    if sqlstate in {"23502", "23514", "22001"}:
        return _error_response(request, status_code=422, code="validation_error", message="Request validation failed")
    return await unhandled_exception_handler(request, exc)
