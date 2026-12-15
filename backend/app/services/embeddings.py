import math
import re
from uuid import UUID

import httpx
from fastapi import HTTPException
from app.core.db_types import Connection

from app.core.config import Settings, get_settings
from app.core.http import request_http

EMBEDDING_DIMENSIONS = 768
_SAFE_MODEL = re.compile(r"^[a-z0-9-]+$")


class EmbeddingUnavailable(Exception):
    """The Gemini embedding service is missing or temporarily unavailable."""


def request_embedding(text: str, task_type: str, settings: Settings | None = None) -> list[float]:
    settings = settings or get_settings()
    model = settings.gemini_embedding_model
    if not settings.gemini_api_key or not _SAFE_MODEL.fullmatch(model):
        raise EmbeddingUnavailable("embedding_provider_not_configured")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:embedContent"
    payload = {
        "model": f"models/{model}",
        "content": {"parts": [{"text": text[:1800]}]},
        "taskType": task_type,
        "outputDimensionality": EMBEDDING_DIMENSIONS,
    }
    try:
        response = request_http(
            "POST", url,
            headers={"x-goog-api-key": settings.gemini_api_key},
            json=payload,
            timeout=15,
        )
        response.raise_for_status()
        values = response.json()["embedding"]["values"]
        vector = [float(value) for value in values]
    except (httpx.HTTPError, KeyError, TypeError, ValueError) as exc:
        raise EmbeddingUnavailable(type(exc).__name__) from exc
    if len(vector) != EMBEDDING_DIMENSIONS:
        raise EmbeddingUnavailable("embedding_dimension_mismatch")
    magnitude = math.sqrt(sum(value * value for value in vector))
    if not magnitude:
        raise EmbeddingUnavailable("empty_embedding")
    return [value / magnitude for value in vector]


def vector_literal(vector: list[float]) -> str:
    if len(vector) != EMBEDDING_DIMENSIONS:
        raise ValueError("Unexpected embedding dimensions")
    return "[" + ",".join(format(value, ".9g") for value in vector) + "]"


def parse_vector(value: str | None) -> list[float] | None:
    if not value or not value.startswith("[") or not value.endswith("]"):
        return None
    try:
        vector = [float(part) for part in value[1:-1].split(",")]
    except ValueError:
        return None
    if len(vector) != EMBEDDING_DIMENSIONS:
        return None
    return vector


def dot_product(left: list[float], right: list[float]) -> float:
    return sum(a * b for a, b in zip(left, right, strict=True))


def stored_vectors(connection: Connection, idea_ids: list[UUID], model: str) -> dict[str, list[float]]:
    if not idea_ids:
        return {}
    ready = connection.execute("select to_regclass('public.idea_embeddings') is not null as available").fetchone()
    if not ready["available"]:
        return {}
    rows = connection.execute(
        "select idea_id::text,embedding::text as embedding from public.idea_embeddings where idea_id=any(%s::uuid[]) and model=%s",
        (idea_ids,model),
    ).fetchall()
    parsed = {row["idea_id"]: parse_vector(row["embedding"]) for row in rows}
    return {idea_id: vector for idea_id,vector in parsed.items() if vector is not None}


def require_embedding_table(connection: Connection) -> None:
    ready = connection.execute("select to_regclass('public.idea_embeddings') is not null as available").fetchone()
    if not ready["available"]:
        raise HTTPException(status_code=503,detail="Semantic search requires the pgvector extension")


def delete_stored_embedding(connection: Connection, idea_id: UUID) -> None:
    ready = connection.execute("select to_regclass('public.idea_embeddings') is not null as available").fetchone()
    if ready["available"]:
        connection.execute("delete from public.idea_embeddings where idea_id=%s",(idea_id,))
