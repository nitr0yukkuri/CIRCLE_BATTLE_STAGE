import logging
import re
import time
import asyncio
from contextlib import asynccontextmanager
from uuid import uuid4

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.requests import Request

from app.api.routes.health import router as health_router
from app.api.routes.images import router as images_router
from app.api.routes.embeddings import router as embeddings_router
from app.api.routes.chat import router as chat_router
from app.api.routes.ai import router as ai_router
from app.api.routes.ideas import router as ideas_router
from app.api.routes.me import router as me_router
from app.api.routes.notifications import router as notifications_router
from app.api.routes.search import router as search_router
from app.api.routes.safety import router as safety_router
from app.api.routes.specifications import router as specifications_router
from app.api.routes.social import router as social_router
from app.api.routes.teams import router as teams_router
from app.api.routes.users import router as users_router
from app.core.config import Settings, get_settings
from app.core.database import create_database_pool
from app.core.db_types import DatabaseError
from app.core.errors import (
    database_exception_handler,
    http_exception_handler,
    unhandled_exception_handler,
    validation_exception_handler,
)
from app.services.outbox import run_outbox_worker

logger = logging.getLogger("spark.api")
_REQUEST_ID_PATTERN = re.compile(r"^[A-Za-z0-9._:-]{1,128}$")


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    pool = None
    outbox_task: asyncio.Task | None = None
    if settings.database_url:
        pool = create_database_pool(settings.database_url)
        app.state.database_pool = pool
        logger.info("Database connection pool opened")
        outbox_task = asyncio.create_task(run_outbox_worker(app), name="spark-notification-outbox")
    else:
        app.state.database_pool = None
        logger.warning("DATABASE_URL is not configured; database-backed routes will be unavailable")

    try:
        yield
    finally:
        if outbox_task is not None:
            outbox_task.cancel()
            await asyncio.gather(outbox_task, return_exceptions=True)
        if pool is not None:
            pool.close()
            logger.info("Database connection pool closed")


def create_app(settings: Settings, *, serverless: bool = False) -> FastAPI:
    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        description="CIRCLE_BATTLE_STAGE API",
        docs_url="/docs" if settings.app_env != "production" else None,
        redoc_url=None,
        lifespan=None if serverless else lifespan,
        exception_handlers={
            StarletteHTTPException: http_exception_handler,
            RequestValidationError: validation_exception_handler,
            DatabaseError: database_exception_handler,
            Exception: unhandled_exception_handler,
        },
    )
    if not serverless:
        from psycopg import Error as PsycopgError

        app.add_exception_handler(PsycopgError, database_exception_handler)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Request-ID"],
    )
    @app.middleware("http")
    async def request_context(request: Request, call_next):
        candidate = request.headers.get("X-Request-ID", "")
        request_id = candidate if _REQUEST_ID_PATTERN.fullmatch(candidate) else str(uuid4())
        request.state.request_id = request_id
        started_at = time.perf_counter()
        response = await call_next(request)
        duration_ms = (time.perf_counter() - started_at) * 1000
        response.headers["X-Request-ID"] = request_id
        logger.info(
            "request completed method=%s path=%s status=%s duration_ms=%.2f request_id=%s",
            request.method,
            request.url.path,
            response.status_code,
            duration_ms,
            request_id,
        )
        return response
    app.include_router(health_router)
    app.include_router(search_router, prefix="/api")
    app.include_router(ideas_router, prefix="/api")
    app.include_router(me_router, prefix="/api")
    app.include_router(social_router, prefix="/api")
    app.include_router(teams_router, prefix="/api")
    app.include_router(chat_router, prefix="/api")
    app.include_router(ai_router, prefix="/api")
    app.include_router(notifications_router, prefix="/api")
    app.include_router(images_router, prefix="/api")
    app.include_router(embeddings_router, prefix="/api")
    app.include_router(specifications_router, prefix="/api")
    app.include_router(safety_router, prefix="/api")
    app.include_router(users_router, prefix="/api")
    return app
