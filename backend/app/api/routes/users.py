from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from app.core.db_types import Connection

from app.api.routes.ideas import IdeaCard, _IDEA_SELECT
from app.core.auth import AuthenticatedUser, get_optional_current_user
from app.core.database import get_optional_db_connection
from app.services.public_skills import public_skill_names_sql

router = APIRouter(prefix="/users", tags=["profile"])


class PublicUserProfile(BaseModel):
    public_id: str
    anonymous_name: str
    avatar_path: str | None
    created_at: datetime
    skills: list[str] = Field(default_factory=list)
    ideas: list[IdeaCard]


@router.get("/{public_id}", response_model=PublicUserProfile)
def get_public_profile(
    public_id: UUID,
    limit: int = Query(default=30, ge=1, le=100),
    user: AuthenticatedUser | None = Depends(get_optional_current_user),
    connection: Connection = Depends(get_optional_db_connection, scope="function"),
) -> dict:
    profile = connection.execute(
        f"""
        select p.user_id,p.public_id::text,p.anonymous_name,p.avatar_path,p.created_at,
               {public_skill_names_sql("p.user_id")} as skills
        from public.profiles p where p.public_id=%s
        """,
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
    return {
        "public_id": profile["public_id"],
        "anonymous_name": profile["anonymous_name"],
        "avatar_path": profile["avatar_path"],
        "created_at": profile["created_at"],
        "skills": profile["skills"],
        "ideas": ideas,
    }
