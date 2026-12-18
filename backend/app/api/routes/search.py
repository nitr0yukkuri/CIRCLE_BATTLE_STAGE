from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from app.core.db_types import Connection

from app.api.routes.ideas import IdeaCard, IdeaPage, _HIDE_OWN_AND_JOINED_TEAM_IDEAS, _IDEA_SELECT
from app.core.auth import AuthenticatedUser, get_optional_current_user
from app.core.database import get_connection_source, user_scoped_connection
from app.core.pagination import decode_cursor, encode_cursor

router = APIRouter(tags=["search"])


def _keyword_rows(connection: Connection, term: str, pattern: str, user_id: UUID | None) -> list[dict]:
    block = "(%s::uuid is null or i.author_id=%s or not exists (select 1 from public.blocks b where (b.blocker_id=%s and b.blocked_id=i.author_id) or (b.blocker_id=i.author_id and b.blocked_id=%s)))"
    joined_team_filter = f"and {_HIDE_OWN_AND_JOINED_TEAM_IDEAS}" if user_id is not None else ""
    base_query = _IDEA_SELECT + f"""
        where i.visibility='public' and i.status in ('recruiting','closed') and i.deleted_at is null
          and {block} {joined_team_filter}
          and (i.title ilike %s or i.description ilike %s
               or exists(select 1 from public.idea_tags st join public.tags sg on sg.id=st.tag_id where st.idea_id=i.id and sg.name ilike %s))
        group by i.id,p.public_id,p.anonymous_name
        """
    params: list[object] = [term,term,term,user_id,user_id,user_id,user_id,user_id,user_id]
    if user_id is not None:
        params.extend((user_id,user_id))
    params.extend((pattern,pattern,pattern))
    return connection.execute(
        f"""
        select feed.*,
               0.55*extensions.similarity(feed.title,%s)
             + 0.25*extensions.similarity(feed.description,%s)
             + 0.20*coalesce((select max(extensions.similarity(tag_names.tag,%s)) from unnest(feed.tags) as tag_names(tag)),0) as relevance
        from ({base_query}) feed
        order by relevance desc,feed.published_at desc nulls last,feed.id desc
        limit 5000
        """,
        tuple(params),
    ).fetchall()




@router.get("/ideas/search",response_model=IdeaPage)
def search_ideas(
    http_request: Request,
    q: str = Query(min_length=1,max_length=120),
    cursor: str | None = Query(default=None,min_length=1,max_length=512),
    limit: int = Query(default=20,ge=1,le=100),
    semantic: bool = False,
    user: AuthenticatedUser | None = Depends(get_optional_current_user),
) -> IdeaPage:
    term = q.strip()
    if not term:
        raise HTTPException(status_code=422,detail="Search query must not be blank")
    try:
        data = decode_cursor(cursor)
    except ValueError as exc:
        raise HTTPException(status_code=422,detail="Invalid pagination cursor") from exc

    pattern = "%"+term.replace("\\","\\\\").replace("%","\\%").replace("_","\\_")+"%"
    source = get_connection_source(http_request)
    user_id = user.id if user else None
    search_mode: Literal["keyword","semantic","keyword_fallback"] = "keyword"
    if semantic:
        # Keep older clients working with keyword search without an AI call.
        search_mode = "keyword_fallback"
    with user_scoped_connection(source,user) as connection:
        rows = _keyword_rows(connection,term,pattern,user_id)
        sort_id = "search-keyword"
        offset = 0
        if data is not None:
            if data.get("sort") != sort_id or not isinstance(data.get("offset"),int) or data["offset"] < 0:
                raise HTTPException(status_code=422,detail="Invalid pagination cursor; restart the search")
            offset = data["offset"]
        for row in rows:
            row.pop("relevance",None)
        selected = rows[offset:offset+limit]
        for row in selected:
            if user:
                connection.execute(
                    "insert into public.user_idea_events(user_id,idea_id,event_type) values (%s,%s,'search')",
                    (user.id,row["id"]),
                )
        next_cursor = encode_cursor({"offset":offset+limit,"sort":sort_id}) if offset+limit < len(rows) else None
        return IdeaPage(items=selected,next_cursor=next_cursor,search_mode=search_mode)
