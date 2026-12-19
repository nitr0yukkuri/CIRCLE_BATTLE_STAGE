import hashlib
from datetime import datetime, timezone
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from app.core.db_types import Connection

from app.core.auth import AuthenticatedUser, get_current_user, get_optional_current_user
from app.core.database import get_authenticated_db_connection, get_optional_db_connection
from app.core.pagination import decode_cursor, encode_cursor
from app.core.config import get_settings
from app.services.embeddings import delete_stored_embedding, dot_product, parse_vector, stored_vectors
from app.services.public_skills import public_skill_names_sql

router = APIRouter(prefix="/ideas", tags=["ideas"])


class IdeaInput(BaseModel):
    title: str = Field(min_length=1, max_length=80)
    description: str = Field(min_length=1, max_length=5000)
    background: str | None = Field(default=None, max_length=5000)
    max_members: int = Field(default=4, ge=2, le=30)
    status: Literal["draft", "recruiting"] = "draft"
    tags: list[str] = Field(default_factory=list, max_length=20)
    image_paths: list[str] = Field(default_factory=list, max_length=5)

    @field_validator("tags")
    @classmethod
    def validate_tags(cls, tags: list[str]) -> list[str]:
        cleaned = [tag.strip() for tag in tags if tag.strip()]
        if any(len(tag) > 40 for tag in cleaned):
            raise ValueError("Tags must be 40 characters or fewer")
        return list(dict.fromkeys(cleaned))


class IdeaPatch(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=80)
    description: str | None = Field(default=None, min_length=1, max_length=5000)
    background: str | None = Field(default=None, max_length=5000)
    max_members: int | None = Field(default=None, ge=2, le=30)
    status: Literal["draft", "recruiting", "closed"] | None = None
    tags: list[str] | None = Field(default=None, max_length=20)
    image_paths: list[str] | None = Field(default=None, max_length=5)

    @field_validator("tags")
    @classmethod
    def validate_patch_tags(cls, tags: list[str] | None) -> list[str] | None:
        if tags is None:
            return None
        cleaned = [tag.strip() for tag in tags if tag.strip()]
        if any(len(tag) > 40 for tag in cleaned):
            raise ValueError("Tags must be 40 characters or fewer")
        return list(dict.fromkeys(cleaned))


class IdeaCard(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    description: str
    background: str | None
    tags: list[str]
    image_positions: list[int]
    likes: int
    proposals: int
    status: str
    max_members: int
    created_at: datetime
    updated_at: datetime
    published_at: datetime | None
    author_public_id: str
    author_name: str
    author_skills: list[str] = Field(default_factory=list)
    is_liked: bool = False
    is_bookmarked: bool = False
    can_delete: bool = False


class IdeaPage(BaseModel):
    items: list[IdeaCard]
    next_cursor: str | None = None
    search_mode: Literal["keyword","semantic","keyword_fallback"] | None = None


_IDEA_SELECT = f"""
select i.id::text as id, i.title, i.description, i.background, i.status,
       i.max_members, i.created_at, i.updated_at, i.published_at,
       p.public_id::text as author_public_id, p.anonymous_name as author_name,
       {public_skill_names_sql("i.author_id")} as author_skills,
       coalesce(array_agg(distinct t.name) filter (where t.name is not null), '{{}}') as tags,
       coalesce(array_agg(distinct ii.position) filter (where ii.position is not null), '{{}}') as image_positions,
       count(distinct l.user_id)::int as likes,
       count(distinct pr.id)::int as proposals,
       spark_rls.can_delete_idea(i.id) as can_delete,
       exists(select 1 from public.likes mine where mine.idea_id=i.id and mine.user_id=%s) as is_liked,
       exists(select 1 from public.bookmarks mine where mine.idea_id=i.id and mine.user_id=%s) as is_bookmarked
from public.ideas i
join public.profiles p on p.user_id=i.author_id
left join public.idea_tags it on it.idea_id=i.id
left join public.tags t on t.id=it.tag_id
left join public.idea_images ii on ii.idea_id=i.id
left join public.likes l on l.idea_id=i.id
left join public.proposals pr on pr.idea_id=i.id
"""

_HIDE_OWN_AND_JOINED_TEAM_IDEAS = """
(i.author_id <> %s and not exists (
    select 1
    from public.teams joined_team
    join public.team_members joined_member on joined_member.team_id=joined_team.id
    where joined_team.idea_id=i.id
      and joined_team.status='active'
      and joined_member.user_id=%s
      and joined_member.left_at is null
))
"""


_DIVERSITY_RERANK_LIMIT = 100

def _select_public_ideas(connection: Connection, user_id: UUID | None, limit: int = 5000) -> list[dict]:
    block_sql = (
        "(%s::uuid is null or i.author_id=%s or not exists (select 1 from public.blocks b "
        "where (b.blocker_id=%s and b.blocked_id=i.author_id) "
        "or (b.blocker_id=i.author_id and b.blocked_id=%s)))"
    )
    joined_team_sql = f"and {_HIDE_OWN_AND_JOINED_TEAM_IDEAS}" if user_id is not None else ""
    params: list[object] = [user_id, user_id, user_id, user_id, user_id, user_id]
    if user_id is not None:
        params.extend((user_id, user_id))
    params.append(limit)
    rows = connection.execute(
        _IDEA_SELECT
        + f" where i.visibility='public' and i.status in ('recruiting','closed') and i.deleted_at is null and {block_sql} {joined_team_sql} "
        + "group by i.id,p.public_id,p.anonymous_name order by i.published_at desc nulls last,i.id desc limit %s",
        tuple(params),
    ).fetchall()
    return rows


def _tag_interests(connection: Connection, user_id: UUID | None) -> dict[str, float]:
    if user_id is None:
        return {}
    rows = connection.execute(
        """
        select lower(t.name) as name,
               sum(case e.event_type when 'view' then 1 when 'search' then 2 when 'like' then 3
                    when 'bookmark' then 5 when 'application' then 8 else 0 end)::float as weight
        from public.user_idea_events e
        join public.idea_tags it on it.idea_id=e.idea_id
        join public.tags t on t.id=it.tag_id
        where e.user_id=%s and e.created_at >= now() - interval '90 days'
        group by lower(t.name)
        """,
        (user_id,),
    ).fetchall()
    return {row["name"]: float(row["weight"] or 0) for row in rows}


def _personal_similarity_scores(connection: Connection, rows: list[dict], user_id: UUID | None) -> dict[str, float]:
    if user_id is None or not rows:
        return {}
    settings = get_settings()
    ready = connection.execute("select to_regclass('public.idea_embeddings') is not null as available").fetchone()
    if not ready["available"]:
        return {}
    events = connection.execute(
        """
        select e.idea_id,e.event_type,ie.embedding::text as embedding
        from public.user_idea_events e join public.idea_embeddings ie on ie.idea_id=e.idea_id
        where e.user_id=%s and e.created_at>=now()-interval '90 days' and ie.model=%s
        order by e.created_at desc limit 200
        """,
        (user_id,settings.gemini_embedding_model),
    ).fetchall()
    if not events:
        return {}
    weights = {"view":1,"search":2,"like":3,"bookmark":5,"application":8}
    total = 0.0
    preference = [0.0] * 768
    for event in events:
        vector = parse_vector(event["embedding"])
        weight = weights.get(event["event_type"],0)
        if vector is None or weight == 0:
            continue
        total += weight
        for index,value in enumerate(vector):
            preference[index] += value * weight
    if not total:
        return {}
    magnitude = sum(value * value for value in preference) ** 0.5
    if not magnitude:
        return {}
    preference = [value / magnitude for value in preference]
    idea_ids = [UUID(row["id"]) for row in rows]
    vectors = stored_vectors(connection,idea_ids,settings.gemini_embedding_model)
    return {
        idea_id:max(0.0,dot_product(preference,vector))
        for idea_id,vector in vectors.items()
    }


def _recommended_order(
    rows: list[dict],
    interests: dict[str, float],
    semantic_scores: dict[str, float] | None = None,
) -> list[dict]:
    if not rows:
        return []
    max_interest = max((sum(interests.get(tag.lower(), 0) for tag in row["tags"]) for row in rows), default=0)
    max_popularity = max((row["likes"] + row["proposals"] * 0.5 for row in rows), default=0)
    now = datetime.now(timezone.utc)
    ranked: list[dict] = []
    for row in rows:
        tag_score = sum(interests.get(tag.lower(), 0) for tag in row["tags"])
        personal_score = (
            semantic_scores.get(row["id"],0.0)
            if semantic_scores
            else (tag_score / max_interest if max_interest else 0)
        )
        popularity = row["likes"] + row["proposals"] * 0.5
        age_days = max(0.0, (now - row["created_at"].astimezone(timezone.utc)).total_seconds() / 86400)
        row["_base_score"] = (
            0.45 * personal_score
            + 0.20 * (popularity / max_popularity if max_popularity else 0)
            + 0.15 / (1 + age_days / 30)
            + 0.10 * (1 if row["status"] == "recruiting" else 0)
        )
        ranked.append(row)

    ranked.sort(
        key=lambda row: (
            row["_base_score"],
            row["published_at"] or row["created_at"],
            row["id"],
        ),
        reverse=True,
    )

    # Greedy diversity ordering over all 5,000 possible rows is quadratic.
    # Re-rank only leading candidates; keep the remaining rows score-sorted.
    candidate_count = min(len(ranked), _DIVERSITY_RERANK_LIMIT)
    remaining = ranked[:candidate_count]
    ordered: list[dict] = []
    shown_tags: dict[str, int] = {}
    for _ in range(candidate_count):
        best_index = max(
            range(len(remaining)),
            key=lambda index: (
                remaining[index]["_base_score"]
                + 0.10
                * max(
                    (1 / (1 + shown_tags.get(tag.lower(), 0)) for tag in remaining[index]["tags"]),
                    default=1,
                ),
                remaining[index]["published_at"] or remaining[index]["created_at"],
                remaining[index]["id"],
            ),
        )
        best = remaining.pop(best_index)
        for tag in best["tags"]:
            key = tag.lower()
            shown_tags[key] = shown_tags.get(key, 0) + 1
        ordered.append(best)

    ordered.extend(ranked[candidate_count:])
    for row in ordered:
        row.pop("_base_score", None)
    return ordered


def _page(rows: list[dict], cursor: str | None, limit: int, sort: str) -> IdeaPage:
    try:
        data = decode_cursor(cursor)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail="Invalid pagination cursor") from exc
    offset = 0
    if data is not None:
        if data.get("sort") != sort or not isinstance(data.get("offset"), int) or data["offset"] < 0:
            raise HTTPException(status_code=422, detail="Invalid pagination cursor")
        offset = data["offset"]
    selected = rows[offset : offset + limit]
    next_cursor = None
    if offset + limit < len(rows):
        next_cursor = encode_cursor({"offset": offset + limit, "sort": sort})
    return IdeaPage(items=selected, next_cursor=next_cursor)


@router.get("", response_model=IdeaPage)
@router.get("/feed", response_model=IdeaPage)
def get_idea_feed(
    cursor: str | None = Query(default=None, min_length=1, max_length=512),
    limit: int = Query(default=20, ge=1, le=100),
    sort: Literal["recommended", "new"] = "recommended",
    user: AuthenticatedUser | None = Depends(get_optional_current_user),
    connection: Connection = Depends(get_optional_db_connection, scope="function"),
) -> IdeaPage:
    rows = _select_public_ideas(connection, user.id if user else None)
    if sort == "new":
        rows.sort(key=lambda row: (row["published_at"] or row["created_at"], row["id"]), reverse=True)
    else:
        semantic_scores = _personal_similarity_scores(connection,rows,user.id if user else None)
        rows = _recommended_order(
            rows,
            _tag_interests(connection,user.id if user else None),
            semantic_scores or None,
        )
    return _page(rows, cursor, limit, sort)


def _set_tags(connection: Connection, idea_id: str, tags: list[str]) -> None:
    connection.execute("delete from public.idea_tags where idea_id=%s", (idea_id,))
    for name in dict.fromkeys(tag.strip() for tag in tags if tag.strip()):
        slug = f"tag-{hashlib.sha256(name.casefold().encode('utf-8')).hexdigest()[:20]}"
        row = connection.execute(
            "insert into public.tags(name,slug) values (%s,%s) on conflict (slug) do update set name=excluded.name returning id",
            (name, slug),
        ).fetchone()
        connection.execute("insert into public.idea_tags(idea_id,tag_id) values (%s,%s)", (idea_id, row["id"]))


def _set_images(connection: Connection, user_id: UUID, idea_id: str, paths: list[str]) -> None:
    if len(paths) > 5 or any(not path.startswith(f"{user_id}/") or len(path) > 500 for path in paths):
        raise HTTPException(status_code=422, detail="Image paths must belong to the current user; up to five images are allowed")
    if len(set(paths)) != len(paths):
        raise HTTPException(status_code=422, detail="Duplicate image paths are not allowed")
    if paths:
        existing = {row["storage_path"] for row in connection.execute(
            "select storage_path from public.idea_images where idea_id=%s", (idea_id,),
        ).fetchall()}
        for path in paths:
            if path not in existing:
                uploaded = connection.execute(
                    "select spark_rls.is_uploaded_idea_image(%s::uuid,%s::text) as uploaded", (idea_id,path),
                ).fetchone()["uploaded"]
                if not uploaded:
                    raise HTTPException(status_code=422, detail="画像のアップロードを確認できませんでした。")
    connection.execute("delete from public.idea_images where idea_id=%s", (idea_id,))
    for position, path in enumerate(dict.fromkeys(paths)):
        connection.execute(
            "insert into public.idea_images(idea_id,storage_path,position) values (%s,%s,%s)",
            (idea_id, path, position),
        )


@router.post("", response_model=IdeaCard, status_code=status.HTTP_201_CREATED)
def create_idea(
    body: IdeaInput,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    if body.image_paths and any(not path.startswith(f"{user.id}/") for path in body.image_paths):
        raise HTTPException(status_code=422, detail="Image paths must belong to the current user")
    is_public = body.status == "recruiting"
    row = connection.execute(
        """
        insert into public.ideas(author_id,title,description,background,status,visibility,max_members,published_at)
        values (%s,%s,%s,%s,%s,%s,%s,case when %s then now() else null end)
        returning id::text
        """,
        (user.id, body.title.strip(), body.description.strip(), body.background, body.status,
         "public" if is_public else "private", body.max_members, is_public),
    ).fetchone()
    idea_id = row["id"]
    _set_tags(connection, idea_id, body.tags)
    _set_images(connection, user.id, idea_id, body.image_paths)
    return get_idea_by_id(idea_id, user, connection)


def _load_one(connection: Connection, idea_id: str, user_id: UUID | None) -> dict:
    access = "i.deleted_at is null and i.visibility='public' and i.status in ('recruiting','closed')"
    if user_id:
        access = f"({access} or i.author_id=%s or exists (select 1 from public.teams tm join public.team_members mm on mm.team_id=tm.id where tm.idea_id=i.id and tm.status in ('active','dissolved') and mm.user_id=%s and mm.left_at is null))"
    params: list[object] = [user_id, user_id]
    if user_id:
        params.extend((user_id, user_id))
    params.append(idea_id)
    query = _IDEA_SELECT + f" where i.deleted_at is null and {access} and i.id=%s group by i.id,p.public_id,p.anonymous_name"
    row = connection.execute(query, tuple(params)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Idea not found")
    if user_id and row["author_public_id"]:
        blocked = connection.execute(
            "select exists(select 1 from public.blocks where (blocker_id=%s and blocked_id=(select author_id from public.ideas where id=%s)) or (blocked_id=%s and blocker_id=(select author_id from public.ideas where id=%s))) as blocked",
            (user_id, idea_id, user_id, idea_id),
        ).fetchone()["blocked"]
        is_owner = connection.execute("select author_id=%s as own from public.ideas where id=%s", (user_id, idea_id)).fetchone()["own"]
        if blocked and not is_owner:
            raise HTTPException(status_code=404, detail="Idea not found")
    return row


def get_idea_by_id(idea_id: str, user: AuthenticatedUser | None, connection: Connection) -> dict:
    return _load_one(connection, idea_id, user.id if user else None)


@router.get("/{idea_id:uuid}", response_model=IdeaCard)
def get_idea(
    idea_id: UUID,
    user: AuthenticatedUser | None = Depends(get_optional_current_user),
    connection: Connection = Depends(get_optional_db_connection, scope="function"),
) -> dict:
    return get_idea_by_id(str(idea_id), user, connection)


@router.patch("/{idea_id}", response_model=IdeaCard)
def update_idea(
    idea_id: UUID,
    update: IdeaPatch,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    old = connection.execute(
        "select id,title,description,background,author_id,status,max_members from public.ideas where id=%s and deleted_at is null",
        (idea_id,),
    ).fetchone()
    if old is None:
        raise HTTPException(status_code=404, detail="Idea not found")
    if old["author_id"] != user.id:
        raise HTTPException(status_code=403, detail="Only the idea owner can edit it")
    changes = update.model_dump(exclude_unset=True)
    tags = changes.pop("tags", None)
    images = changes.pop("image_paths", None)
    status_value = changes.pop("status", None)
    if changes.get("max_members") is not None:
        count = connection.execute(
            "select count(*)::int as member_count from public.teams t join public.team_members m on m.team_id=t.id where t.idea_id=%s and t.status='active' and m.left_at is null",
            (idea_id,),
        ).fetchone()["member_count"]
        if changes["max_members"] < count:
            raise HTTPException(status_code=409, detail="Member limit cannot be lower than the current team size")
    connection.execute(
        "insert into public.idea_versions(idea_id,editor_id,title,description,background) values (%s,%s,%s,%s,%s)",
        (idea_id, user.id, old["title"], old["description"], old["background"]),
    )
    setters: list[str] = []
    values: list[object] = []
    allowed = {"title", "description", "background", "max_members"}
    for column, value in changes.items():
        if column in allowed:
            setters.append(f"{column}=%s")
            values.append(value.strip() if isinstance(value, str) and column != "background" else value)
    if status_value is not None:
        setters.append("status=%s")
        values.append(status_value)
        setters.append("visibility=%s")
        values.append("private" if status_value == "draft" else "public")
        if status_value == "draft":
            setters.append("published_at=null")
        else:
            setters.append("published_at=coalesce(published_at,now())")
    if setters:
        values.extend((idea_id, user.id))
        connection.execute(
            f"update public.ideas set {', '.join(setters)} where id=%s and author_id=%s",
            tuple(values),
        )
    if tags is not None:
        _set_tags(connection, str(idea_id), tags)
    if images is not None:
        _set_images(connection, user.id, str(idea_id), images)
    if {"title","description","background"}.intersection(changes):
        delete_stored_embedding(connection,idea_id)
    return get_idea_by_id(str(idea_id), user, connection)


@router.delete("/{idea_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_idea(
    idea_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> None:
    result = connection.execute(
        "select spark_rls.delete_idea_as_leader(%s) as result", (idea_id,),
    ).fetchone()["result"]
    if result == "not_found":
        raise HTTPException(status_code=404, detail="Idea not found")
    if result != "deleted":
        raise HTTPException(status_code=403, detail="削除できるのはアイデア投稿者またはグループリーダーです。")


@router.get("/mine/list", response_model=IdeaPage)
def get_my_ideas(
    cursor: str | None = Query(default=None, min_length=1, max_length=512),
    limit: int = Query(default=20, ge=1, le=100),
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> IdeaPage:
    rows = connection.execute(
        _IDEA_SELECT + " where i.author_id=%s and i.deleted_at is null group by i.id,p.public_id,p.anonymous_name order by i.updated_at desc,i.id desc limit 5000",
        (user.id, user.id, user.id),
    ).fetchall()
    try:
        return _page(rows, cursor, limit, "mine")
    except HTTPException:
        raise


@router.post("/{idea_id}/view", status_code=status.HTTP_204_NO_CONTENT)
def record_idea_view(
    idea_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> None:
    connection.execute(
        "insert into public.user_idea_events(user_id,idea_id,event_type) select %s,id,'view' from public.ideas where id=%s and visibility='public' and status in ('recruiting','closed') and deleted_at is null",
        (user.id, idea_id),
    )
