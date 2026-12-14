from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from psycopg import Connection

from app.api.routes.ideas import IdeaCard, _IDEA_SELECT
from app.core.auth import AuthenticatedUser, get_optional_current_user
from app.core.database import get_optional_db_connection

router = APIRouter(prefix="/users", tags=["profile"])


class PublicUserProfile(BaseModel):
    public_id: str
    anonymous_name: str
    avatar_path: str | None
    created_at: datetime
    ideas: list[IdeaCard]


@router.get("/{public_id}", response_model=PublicUserProfile)
def get_public_profile(
    public_id: UUID,
    limit: int = Query(default=30, ge=1, le=100),
    user: AuthenticatedUser | None = Depends(get_optional_current_user),
    connection: Connection = Depends(get_optional_db_connection),
) -> dict:
    profile = connection.execute(
        "select user_id,public_id::text,anonymous_name,avatar_path,created_at from public.profiles where public_id=%s",
        (public_id,),
    ).fetchone()
    if profile is None:
        raise HTTPException(status_code=404, detail="User not found")
    if user:
        blocked = connection.execute(
            "select exists(select 1 from public.blocks where (blocker_id=%s and blocked_id=%s) or (blocker_id=%s and blocked_id=%s)) as yes",
            (user.id,profile["user_id"],profile["user_id"],user.id),
        ).fetchone()["yes"]
        if blocked:
            raise HTTPException(status_code=404, detail="User not found")
    ideas = connection.execute(
        _IDEA_SELECT
        + " where i.author_id=%s and i.visibility='public' and i.status in ('recruiting','closed') and i.deleted_at is null group by i.id,p.public_id,p.anonymous_name order by i.published_at desc nulls last,i.id desc limit %s",
        (user.id if user else None,user.id if user else None,profile["user_id"],limit),
    ).fetchall()
    return {"public_id":profile["public_id"],"anonymous_name":profile["anonymous_name"],"avatar_path":profile["avatar_path"],"created_at":profile["created_at"],"ideas":ideas}
