from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.config import get_settings
from app.core.database import get_authenticated_db_connection, get_connection_source, user_scoped_connection
from app.core.db_types import Connection
from app.services.ai_usage import reserve_daily_request
from app.services.embeddings import EmbeddingUnavailable, delete_stored_embedding, request_embedding, require_embedding_table, vector_literal

router = APIRouter(tags=["semantic search"])


class EmbeddingConsent(BaseModel):
    consent: bool


class EmbeddingStatus(BaseModel):
    idea_id: str
    model: str
    updated_at: datetime


@router.put("/ideas/{idea_id}/embedding", response_model=EmbeddingStatus)
def create_idea_embedding(
    idea_id: UUID,
    body: EmbeddingConsent,
    http_request: Request,
    user: AuthenticatedUser = Depends(get_current_user),
) -> dict:
    if not body.consent:
        raise HTTPException(status_code=403,detail="Consent is required before sending idea text to Gemini Embeddings")
    source = get_connection_source(http_request)
    settings = get_settings()
    with user_scoped_connection(source,user) as connection:
        idea = connection.execute(
            "select id,title,description,background,author_id,deleted_at from public.ideas where id=%s",
            (idea_id,),
        ).fetchone()
        if idea is None or idea["deleted_at"] is not None:
            raise HTTPException(status_code=404,detail="Idea not found")
        if idea["author_id"] != user.id:
            raise HTTPException(status_code=403,detail="Only the idea owner can consent to semantic indexing")
        require_embedding_table(connection)
        if not reserve_daily_request(connection,user.id,settings.ai_daily_limit):
            raise HTTPException(status_code=429,detail="The daily AI request limit has been reached")
    # Commit the reservation before contacting the provider.
    text = f"{idea['title']}\n{idea['description']}\n{idea['background'] or ''}"
    try:
        vector = request_embedding(text,"RETRIEVAL_DOCUMENT",settings)
    except EmbeddingUnavailable as exc:
        raise HTTPException(status_code=503,detail="Gemini Embeddings is unavailable; keyword search remains available") from exc
    with user_scoped_connection(source,user) as connection:
        current = connection.execute(
            "select title,description,background from public.ideas where id=%s and author_id=%s and deleted_at is null for update",
            (idea_id,user.id),
        ).fetchone()
        if current is None:
            raise HTTPException(status_code=404,detail="Idea not found")
        if any(current[key] != idea[key] for key in ("title","description","background")):
            raise HTTPException(status_code=409,detail="Idea changed during indexing; please retry")
        return connection.execute(
            """
            insert into public.idea_embeddings(idea_id,embedding,model)
            values (%s,%s::extensions.vector,%s)
            on conflict (idea_id) do update set embedding=excluded.embedding,model=excluded.model,updated_at=now()
            returning idea_id::text,model,updated_at
            """,
            (idea_id,vector_literal(vector),settings.gemini_embedding_model),
        ).fetchone()


@router.delete("/ideas/{idea_id}/embedding",status_code=status.HTTP_204_NO_CONTENT)
def remove_idea_embedding(
    idea_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> None:
    idea = connection.execute("select author_id from public.ideas where id=%s and deleted_at is null",(idea_id,)).fetchone()
    if idea is None:
        raise HTTPException(status_code=404,detail="Idea not found")
    if idea["author_id"] != user.id:
        raise HTTPException(status_code=403,detail="Only the idea owner can remove its semantic index")
    require_embedding_table(connection)
    delete_stored_embedding(connection,idea_id)
