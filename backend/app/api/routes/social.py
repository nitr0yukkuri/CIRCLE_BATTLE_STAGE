from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field, field_validator
from app.core.db_types import Connection

from app.api.routes.ideas import IdeaCard, IdeaPage, _IDEA_SELECT, _load_one, get_idea_by_id
from app.core.auth import AuthenticatedUser, get_current_user, get_optional_current_user
from app.core.database import get_authenticated_db_connection, get_optional_db_connection
from app.core.pagination import decode_cursor, encode_cursor
from app.services.notifications import enqueue_notification
from app.services.public_skills import public_skill_names_sql

router = APIRouter(tags=["social"])


class ReactionResponse(BaseModel):
    active: bool
    count: int


class ProposalCreate(BaseModel):
    body: str = Field(min_length=1, max_length=2000)

    @field_validator("body")
    @classmethod
    def nonblank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Proposal must not be blank")
        return value


class ProposalUpdate(BaseModel):
    body: str = Field(min_length=1, max_length=2000)

    @field_validator("body")
    @classmethod
    def nonblank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Proposal must not be blank")
        return value


class ProposalReplyCreate(BaseModel):
    body: str = Field(min_length=1, max_length=2000)

    @field_validator("body")
    @classmethod
    def nonblank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Reply must not be blank")
        return value


class ProposalResponse(BaseModel):
    id: str
    body: str
    author_name: str
    author_skills: list[str] = Field(default_factory=list)
    likes: int
    liked_by_me: bool
    adopted_at: datetime | None
    created_at: datetime
    updated_at: datetime


class ProposalReplyResponse(BaseModel):
    id: str
    body: str
    author_name: str
    author_skills: list[str] = Field(default_factory=list)
    created_at: datetime


def _require_not_blocked(connection: Connection, user_id: UUID, other_user_id: UUID) -> None:
    """Blocked users (in either direction) must not interact; pretend the target does not exist."""
    if user_id == other_user_id:
        return
    blocked = connection.execute(
        "select exists(select 1 from public.blocks where (blocker_id=%s and blocked_id=%s) or (blocker_id=%s and blocked_id=%s)) as yes",
        (user_id, other_user_id, other_user_id, user_id),
    ).fetchone()["yes"]
    if blocked:
        raise HTTPException(status_code=404, detail="Not found")


def _require_proposal_access(connection: Connection, proposal_id: UUID, user_id: UUID | None) -> dict:
    row = connection.execute(
        """
        select p.id,p.idea_id,p.author_id,p.body,p.adopted_at,p.created_at,p.updated_at,
               i.author_id as idea_author_id,i.title as idea_title,i.status as idea_status,i.visibility,i.deleted_at,
               exists(select 1 from public.teams t join public.team_members m on m.team_id=t.id
                      where t.idea_id=i.id and t.status='active' and m.user_id=%s and m.left_at is null) as is_member
        from public.proposals p join public.ideas i on i.id=p.idea_id where p.id=%s
        """,
        (user_id, proposal_id),
    ).fetchone()
    if row is None or row["deleted_at"] is not None:
        raise HTTPException(status_code=404, detail="Proposal not found")
    is_owner = row["idea_author_id"] == user_id
    is_public = row["visibility"] == "public" and row["idea_status"] in ("recruiting", "closed")
    if not (is_public or is_owner or row["is_member"]):
        raise HTTPException(status_code=404, detail="Proposal not found")
    return row


def _reply_author(connection: Connection, user_id: UUID) -> dict:
    return connection.execute(
        f"""
        select p.anonymous_name as author_name,{public_skill_names_sql("p.user_id")} as author_skills
        from public.profiles p where p.user_id=%s
        """,
        (user_id,),
    ).fetchone()


def _notify_reply(
    connection: Connection,
    *,
    actor_id: UUID,
    recipient_id: UUID,
    idea_id: UUID,
    idea_title: str,
    body: str,
) -> None:
    if actor_id == recipient_id:
        return
    preview = body if len(body) <= 500 else body[:499] + "…"
    enqueue_notification(
        connection,
        user_id=str(recipient_id),
        kind="reply",
        title=f"{idea_title}への返信",
        body=preview,
        reference_type="idea",
        reference_id=str(idea_id),
    )


@router.put("/ideas/{idea_id}/likes", response_model=ReactionResponse)
def like_idea(
    idea_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> ReactionResponse:
    idea = get_idea_by_id(str(idea_id), user, connection)
    if idea["status"] not in ("recruiting", "closed"):
        raise HTTPException(status_code=409, detail="This idea is not available for reactions")
    connection.execute(
        "insert into public.likes(idea_id,user_id) values (%s,%s) on conflict do nothing",
        (idea_id, user.id),
    )
    connection.execute(
        "insert into public.user_idea_events(user_id,idea_id,event_type) values (%s,%s,'like')",
        (user.id, idea_id),
    )
    count = connection.execute("select count(*)::int as n from public.likes where idea_id=%s", (idea_id,)).fetchone()["n"]
    return ReactionResponse(active=True, count=count)


@router.delete("/ideas/{idea_id}/likes", response_model=ReactionResponse)
def unlike_idea(
    idea_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> ReactionResponse:
    get_idea_by_id(str(idea_id), user, connection)
    connection.execute("delete from public.likes where idea_id=%s and user_id=%s", (idea_id, user.id))
    count = connection.execute("select count(*)::int as n from public.likes where idea_id=%s", (idea_id,)).fetchone()["n"]
    return ReactionResponse(active=False, count=count)


@router.put("/ideas/{idea_id}/bookmarks", response_model=ReactionResponse)
def bookmark_idea(
    idea_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> ReactionResponse:
    idea = get_idea_by_id(str(idea_id), user, connection)
    if idea["status"] == "archived":
        raise HTTPException(status_code=409, detail="This idea is no longer available for bookmarking")
    connection.execute("insert into public.bookmarks(idea_id,user_id) values (%s,%s) on conflict do nothing", (idea_id, user.id))
    connection.execute("insert into public.user_idea_events(user_id,idea_id,event_type) values (%s,%s,'bookmark')", (user.id, idea_id))
    count = connection.execute("select count(*)::int as n from public.bookmarks where idea_id=%s", (idea_id,)).fetchone()["n"]
    return ReactionResponse(active=True, count=count)


@router.delete("/ideas/{idea_id}/bookmarks", response_model=ReactionResponse)
def unbookmark_idea(
    idea_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> ReactionResponse:
    get_idea_by_id(str(idea_id), user, connection)
    connection.execute("delete from public.bookmarks where idea_id=%s and user_id=%s", (idea_id, user.id))
    count = connection.execute("select count(*)::int as n from public.bookmarks where idea_id=%s", (idea_id,)).fetchone()["n"]
    return ReactionResponse(active=False, count=count)


@router.get("/me/bookmarks", response_model=IdeaPage)
def get_bookmarks(
    cursor: str | None = Query(default=None, min_length=1, max_length=512),
    limit: int = Query(default=20, ge=1, le=100),
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> IdeaPage:
    try:
        data = decode_cursor(cursor)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid pagination cursor") from exc
    offset = 0
    if data is not None:
        if data.get("offset", -1) < 0 or not isinstance(data.get("offset"), int):
            raise HTTPException(status_code=422, detail="Invalid pagination cursor")
        offset = data["offset"]
    rows = connection.execute(
        _IDEA_SELECT
        + """ join public.bookmarks bm on bm.idea_id=i.id and bm.user_id=%s
        where i.deleted_at is null
          and ((i.visibility='public' and i.status in ('recruiting','closed'))
               or i.author_id=%s
               or exists (select 1 from public.teams tm join public.team_members mm on mm.team_id=tm.id
                          where tm.idea_id=i.id and tm.status='active' and mm.user_id=%s and mm.left_at is null))
          and (i.author_id=%s or not exists (select 1 from public.blocks b
               where (b.blocker_id=%s and b.blocked_id=i.author_id) or (b.blocker_id=i.author_id and b.blocked_id=%s)))
        group by i.id,p.public_id,p.anonymous_name,bm.created_at order by bm.created_at desc,i.id desc limit 5000""",
        (user.id,) * 8,
    ).fetchall()
    page_rows = rows[offset : offset + limit]
    next_cursor = encode_cursor({"offset": offset + limit}) if offset + limit < len(rows) else None
    return IdeaPage(items=page_rows, next_cursor=next_cursor)


@router.get("/ideas/{idea_id}/proposals", response_model=list[ProposalResponse])
def list_proposals(
    idea_id: UUID,
    user: AuthenticatedUser | None = Depends(get_optional_current_user),
    connection: Connection = Depends(get_optional_db_connection, scope="function"),
) -> list[dict]:
    _load_one(connection, str(idea_id), user.id if user else None)
    return connection.execute(
        f"""
        select p.id::text as id,p.body,pr.anonymous_name as author_name,
               {public_skill_names_sql("p.author_id")} as author_skills,
               count(distinct pl.user_id)::int as likes,
               exists(select 1 from public.proposal_likes own where own.proposal_id=p.id and own.user_id=%s) as liked_by_me,
               p.adopted_at,p.created_at,p.updated_at
        from public.proposals p join public.profiles pr on pr.user_id=p.author_id
        left join public.proposal_likes pl on pl.proposal_id=p.id
        where p.idea_id=%s group by p.id,pr.anonymous_name order by p.adopted_at desc nulls last,p.created_at desc
        """,
        (user.id if user else None, idea_id),
    ).fetchall()


@router.post("/ideas/{idea_id}/proposals", response_model=ProposalResponse, status_code=status.HTTP_201_CREATED)
def create_proposal(
    idea_id: UUID,
    body: ProposalCreate,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    idea = connection.execute(
        "select author_id,title,status,visibility,deleted_at from public.ideas where id=%s",
        (idea_id,),
    ).fetchone()
    if idea is None or idea["deleted_at"] is not None:
        raise HTTPException(status_code=404, detail="Idea not found")
    if idea["visibility"] != "public" or idea["status"] != "recruiting":
        raise HTTPException(status_code=409, detail="This idea is not accepting proposals")
    _require_not_blocked(connection, user.id, idea["author_id"])
    row = connection.execute(
        "insert into public.proposals(idea_id,author_id,body) values (%s,%s,%s) returning id::text,body,adopted_at,created_at,updated_at",
        (idea_id, user.id, body.body.strip()),
    ).fetchone()
    _notify_reply(
        connection, actor_id=user.id, recipient_id=idea["author_id"],
        idea_id=idea_id, idea_title=idea["title"], body=row["body"],
    )
    return {**row, **_reply_author(connection, user.id), "likes": 0, "liked_by_me": False}


@router.patch("/proposals/{proposal_id}", response_model=ProposalResponse)
def update_proposal(
    proposal_id: UUID,
    body: ProposalUpdate,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    proposal = _require_proposal_access(connection, proposal_id, user.id)
    if proposal["author_id"] != user.id:
        raise HTTPException(status_code=403, detail="Only the proposal author can edit it")
    row = connection.execute(
        "update public.proposals set body=%s,updated_at=now() where id=%s returning id::text,body,adopted_at,created_at,updated_at",
        (body.body.strip(), proposal_id),
    ).fetchone()
    count = connection.execute("select count(*)::int as n from public.proposal_likes where proposal_id=%s", (proposal_id,)).fetchone()["n"]
    return {**row, **_reply_author(connection, user.id), "likes": count,
            "liked_by_me": bool(connection.execute("select exists(select 1 from public.proposal_likes where proposal_id=%s and user_id=%s) as yes", (proposal_id, user.id)).fetchone()["yes"])}


@router.delete("/proposals/{proposal_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_proposal(
    proposal_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> None:
    proposal = _require_proposal_access(connection, proposal_id, user.id)
    if proposal["author_id"] != user.id:
        raise HTTPException(status_code=403, detail="Only the proposal author can delete it")
    connection.execute("delete from public.proposals where id=%s and author_id=%s", (proposal_id, user.id))


@router.post("/proposals/{proposal_id}/adopt", response_model=ProposalResponse)
def adopt_proposal(
    proposal_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    proposal = _require_proposal_access(connection, proposal_id, user.id)
    if proposal["idea_author_id"] != user.id:
        raise HTTPException(status_code=403, detail="Only the idea owner can adopt a proposal")
    connection.execute("select id from public.ideas where id=%s for update", (proposal["idea_id"],))
    connection.execute("update public.proposals set adopted_at=null where idea_id=%s", (proposal["idea_id"],))
    row = connection.execute(
        "update public.proposals set adopted_at=now() where id=%s returning id::text,body,adopted_at,created_at,updated_at",
        (proposal_id,),
    ).fetchone()
    count = connection.execute("select count(*)::int as n from public.proposal_likes where proposal_id=%s", (proposal_id,)).fetchone()["n"]
    return {**row, **_reply_author(connection, proposal["author_id"]), "likes": count,
            "liked_by_me":bool(connection.execute("select exists(select 1 from public.proposal_likes where proposal_id=%s and user_id=%s) as yes", (proposal_id,user.id)).fetchone()["yes"])}


@router.put("/proposals/{proposal_id}/likes", response_model=ReactionResponse)
def like_proposal(
    proposal_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> ReactionResponse:
    _require_proposal_access(connection, proposal_id, user.id)
    connection.execute("insert into public.proposal_likes(proposal_id,user_id) values (%s,%s) on conflict do nothing", (proposal_id,user.id))
    count = connection.execute("select count(*)::int as n from public.proposal_likes where proposal_id=%s", (proposal_id,)).fetchone()["n"]
    return ReactionResponse(active=True,count=count)


@router.delete("/proposals/{proposal_id}/likes", response_model=ReactionResponse)
def unlike_proposal(
    proposal_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> ReactionResponse:
    _require_proposal_access(connection, proposal_id, user.id)
    connection.execute("delete from public.proposal_likes where proposal_id=%s and user_id=%s", (proposal_id,user.id))
    count = connection.execute("select count(*)::int as n from public.proposal_likes where proposal_id=%s", (proposal_id,)).fetchone()["n"]
    return ReactionResponse(active=False,count=count)


@router.get("/proposals/{proposal_id}/replies", response_model=list[ProposalReplyResponse])
def list_replies(
    proposal_id: UUID,
    user: AuthenticatedUser | None = Depends(get_optional_current_user),
    connection: Connection = Depends(get_optional_db_connection, scope="function"),
) -> list[dict]:
    _require_proposal_access(connection, proposal_id, user.id if user else None)
    return connection.execute(
        f"""
        select r.id::text as id,r.body,p.anonymous_name as author_name,r.created_at,
               {public_skill_names_sql("r.author_id")} as author_skills
        from public.proposal_replies r
        join public.profiles p on p.user_id=r.author_id
        where r.proposal_id=%s order by r.created_at,r.id
        """,
        (proposal_id,),
    ).fetchall()


@router.post("/proposals/{proposal_id}/replies", response_model=ProposalReplyResponse, status_code=status.HTTP_201_CREATED)
def create_reply(
    proposal_id: UUID,
    body: ProposalReplyCreate,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    proposal = _require_proposal_access(connection, proposal_id, user.id)
    if proposal["idea_status"] != "recruiting" or proposal["visibility"] != "public":
        raise HTTPException(status_code=409, detail="This idea is not accepting replies")
    _require_not_blocked(connection, user.id, proposal["idea_author_id"])
    _require_not_blocked(connection, user.id, proposal["author_id"])
    row = connection.execute(
        "insert into public.proposal_replies(proposal_id,author_id,body) values (%s,%s,%s) returning id::text,body,created_at",
        (proposal_id,user.id,body.body.strip()),
    ).fetchone()
    _notify_reply(
        connection, actor_id=user.id, recipient_id=proposal["author_id"],
        idea_id=proposal["idea_id"], idea_title=proposal["idea_title"], body=row["body"],
    )
    return {**row, **_reply_author(connection, user.id)}
