from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field, field_validator
from app.core.db_types import Connection

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.database import get_authenticated_db_connection
from app.core.pagination import decode_cursor, encode_cursor
from app.api.routes.teams import _require_team_member
from app.services.notifications import enqueue_notification
from app.services.decision_detection import detect_decision

router = APIRouter(tags=["team collaboration"])


class MessageCreate(BaseModel):
    body: str = Field(min_length=1, max_length=5000)
    client_message_id: UUID | None = None

    @field_validator("body")
    @classmethod
    def nonblank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Message must not be blank")
        return value


class MessageUpdate(BaseModel):
    body: str = Field(min_length=1, max_length=5000)

    @field_validator("body")
    @classmethod
    def nonblank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Message must not be blank")
        return value


class MessageResponse(BaseModel):
    id: str
    sender_public_id: str
    sender_name: str
    body: str
    created_at: datetime
    edited_at: datetime | None
    deleted: bool


class MessagePage(BaseModel):
    items: list[MessageResponse]
    next_cursor: str | None = None


class DecisionCreate(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    body: str = Field(min_length=1, max_length=5000)
    status: str = "undecided"


class DecisionUpdate(BaseModel):
    title: str | None = Field(default=None, min_length=1, max_length=160)
    body: str | None = Field(default=None, min_length=1, max_length=5000)
    status: str | None = None


class DecisionResponse(BaseModel):
    id: str
    title: str
    body: str
    status: str
    author_public_id: str
    author_name: str
    created_at: datetime
    updated_at: datetime
    source_message_id: str | None = None


class SkillInput(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    level: int = Field(default=1, ge=1, le=5)


class UserSkill(BaseModel):
    name: str
    slug: str
    level: int


class RequirementInput(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    description: str = Field(default="", max_length=2000)
    skill_id: UUID | None = None
    required: bool = True


class RequirementResponse(BaseModel):
    id: str
    skill_id: str | None
    title: str
    description: str
    required: bool
    created_by: str
    created_at: datetime


class TechnologyInput(BaseModel):
    category: str = Field(min_length=1, max_length=80)
    technology: str = Field(min_length=1, max_length=120)
    notes: str = Field(default="", max_length=2000)
    status: str = "candidate"


class TechnologyUpdate(BaseModel):
    category: str | None = Field(default=None, min_length=1, max_length=80)
    technology: str | None = Field(default=None, min_length=1, max_length=120)
    notes: str | None = Field(default=None, max_length=2000)
    status: str | None = None


class TechnologyResponse(BaseModel):
    id: str
    category: str
    technology: str
    notes: str
    status: str
    created_by: str
    created_at: datetime
    updated_at: datetime


def _message_rows(connection: Connection, team_id: UUID, before: dict | None, limit: int) -> list[dict]:
    if before is None:
        boundary = (None, None)
    else:
        boundary = (before["created_at"], before["id"])
    return connection.execute(
        """
        select m.id::text as id,p.public_id::text as sender_public_id,
               coalesce(case when t.status='active' and pp.share_full_name_with_team
                             then nullif(btrim(pp.full_name),'') end,p.anonymous_name) as sender_name,
               case when m.deleted_at is null then m.body else 'メッセージを削除しました' end as body,
               m.created_at,m.edited_at,(m.deleted_at is not null) as deleted
        from public.messages m join public.profiles p on p.user_id=m.sender_id
        join public.teams t on t.id=m.team_id
        left join public.private_profiles pp on pp.user_id=m.sender_id
        where m.team_id=%s and (%s::timestamptz is null or (m.created_at,m.id)<(%s::timestamptz,%s::uuid))
        order by m.created_at desc,m.id desc limit %s
        """,
        (team_id,boundary[0],boundary[0],boundary[1],limit+1),
    ).fetchall()


def _sync_message_decision(connection: Connection, team_id: UUID, message_id: str | UUID,
                           author_id: UUID, message: str | None) -> None:
    """Keep automatically recorded decisions aligned with their source.

    Recorded decisions remain until the idea author removes them.
    """
    decision = detect_decision(message) if message else None
    if decision is None:
        return
    title, body = decision
    connection.execute(
        """
        insert into public.decisions(team_id,author_id,title,body,status,source_message_id)
        values (%s,%s,%s,%s,'decided',%s)
        on conflict (source_message_id) where source_message_id is not null do update
          set title=excluded.title,body=excluded.body,updated_at=now()
          where public.decisions.removed_at is null
        """,
        (team_id, author_id, title, body, message_id),
    )


@router.get("/teams/{team_id}/messages", response_model=MessagePage)
def list_messages(
    team_id: UUID,
    cursor: str | None = Query(default=None, min_length=1, max_length=512),
    limit: int = Query(default=30, ge=1, le=100),
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> MessagePage:
    _require_team_member(connection,team_id,user.id,active=False)
    before = None
    if cursor:
        try:
            before = decode_cursor(cursor)
            datetime.fromisoformat(before["created_at"])
            UUID(before["id"])
        except (ValueError, KeyError, TypeError) as exc:
            raise HTTPException(status_code=422, detail="Invalid pagination cursor") from exc
    rows = _message_rows(connection,team_id,before,limit)
    has_more = len(rows) > limit
    items = rows[:limit]
    next_cursor = None
    if has_more and items:
        last = items[-1]
        next_cursor = encode_cursor({"created_at":last["created_at"].isoformat(),"id":last["id"]})
    return MessagePage(items=items,next_cursor=next_cursor)


@router.post("/teams/{team_id}/messages", response_model=MessageResponse, status_code=status.HTTP_201_CREATED)
def send_message(
    team_id: UUID,
    body: MessageCreate,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    _require_team_member(connection,team_id,user.id)
    if body.client_message_id:
        row = connection.execute(
            "insert into public.messages(team_id,sender_id,client_message_id,body) values (%s,%s,%s,%s) on conflict(team_id,sender_id,client_message_id) where client_message_id is not null do nothing returning id::text,created_at,edited_at,deleted_at,body",
            (team_id,user.id,body.client_message_id,body.body.strip()),
        ).fetchone()
        created = row is not None
        if row is None:
            row = connection.execute("select id::text,created_at,edited_at,deleted_at,body from public.messages where team_id=%s and sender_id=%s and client_message_id=%s", (team_id,user.id,body.client_message_id)).fetchone()
    else:
        row = connection.execute("insert into public.messages(team_id,sender_id,body) values (%s,%s,%s) returning id::text,created_at,edited_at,deleted_at,body", (team_id,user.id,body.body.strip())).fetchone()
        created = True
    sender = connection.execute(
        """
        select p.public_id::text,p.anonymous_name,
               coalesce(case when t.status='active' and pp.share_full_name_with_team
                             then nullif(btrim(pp.full_name),'') end,p.anonymous_name) as sender_name
        from public.profiles p join public.teams t on t.id=%s
        left join public.private_profiles pp on pp.user_id=p.user_id
        where p.user_id=%s
        """,
        (team_id,user.id),
    ).fetchone()
    if created:
        _sync_message_decision(connection, team_id, row["id"], user.id, row["body"])
        recipients = connection.execute("select user_id from public.team_members where team_id=%s and left_at is null and user_id<>%s", (team_id,user.id)).fetchall()
        for recipient in recipients:
            enqueue_notification(connection,user_id=str(recipient["user_id"]),kind="chat_message",title="新しい返信があります",body=f"{sender['anonymous_name']}さんがチームにメッセージを送信しました。",reference_type="team",reference_id=str(team_id))
    return {"id":row["id"],"sender_public_id":sender["public_id"],"sender_name":sender["sender_name"],"body":row["body"],"created_at":row["created_at"],"edited_at":row["edited_at"],"deleted":row["deleted_at"] is not None}


@router.patch("/messages/{message_id}", response_model=MessageResponse)
def edit_message(
    message_id: UUID,
    body: MessageUpdate,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    row = connection.execute("select team_id,sender_id,deleted_at from public.messages where id=%s", (message_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Message not found")
    _require_team_member(connection,row["team_id"],user.id)
    if row["sender_id"] != user.id:
        raise HTTPException(status_code=403, detail="Only the message author can edit it")
    if row["deleted_at"] is not None:
        raise HTTPException(status_code=409, detail="Deleted messages cannot be edited")
    updated = connection.execute("update public.messages set body=%s,edited_at=now() where id=%s returning id::text,team_id,sender_id,body,created_at,edited_at,deleted_at", (body.body.strip(),message_id)).fetchone()
    _sync_message_decision(connection, row["team_id"], message_id, user.id, updated["body"])
    sender = connection.execute(
        """
        select p.public_id::text,p.anonymous_name,
               coalesce(case when t.status='active' and pp.share_full_name_with_team
                             then nullif(btrim(pp.full_name),'') end,p.anonymous_name) as sender_name
        from public.profiles p join public.teams t on t.id=%s
        left join public.private_profiles pp on pp.user_id=p.user_id
        where p.user_id=%s
        """,
        (updated["team_id"],user.id),
    ).fetchone()
    return {"id":updated["id"],"sender_public_id":sender["public_id"],"sender_name":sender["sender_name"],"body":updated["body"],"created_at":updated["created_at"],"edited_at":updated["edited_at"],"deleted":False}


@router.delete("/messages/{message_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_message(
    message_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> None:
    row = connection.execute("select team_id,sender_id,deleted_at from public.messages where id=%s", (message_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Message not found")
    _require_team_member(connection,row["team_id"],user.id)
    if row["sender_id"] != user.id:
        raise HTTPException(status_code=403, detail="Only the message author can delete it")
    connection.execute("update public.messages set deleted_at=coalesce(deleted_at,now()) where id=%s", (message_id,))
    _sync_message_decision(connection, row["team_id"], message_id, user.id, None)


@router.get("/teams/{team_id}/decisions", response_model=list[DecisionResponse])
def list_decisions(
    team_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> list[dict]:
    _require_team_member(connection,team_id,user.id,active=False)
    return connection.execute(
        """
        select d.id::text,d.title,d.body,d.status,p.public_id::text as author_public_id,
               coalesce(case when t.status='active' and pp.share_full_name_with_team
                             then nullif(btrim(pp.full_name),'') end,p.anonymous_name) as author_name,
               d.created_at,d.updated_at,d.source_message_id::text as source_message_id
        from public.decisions d join public.profiles p on p.user_id=d.author_id
        join public.teams t on t.id=d.team_id
        left join public.private_profiles pp on pp.user_id=d.author_id
        where d.team_id=%s and d.removed_at is null order by d.created_at desc
        """,
        (team_id,),
    ).fetchall()


@router.post("/teams/{team_id}/decisions", response_model=DecisionResponse, status_code=status.HTTP_201_CREATED)
def create_decision(
    team_id: UUID,
    body: DecisionCreate,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    _require_team_member(connection,team_id,user.id)
    if body.status not in ("undecided","decided"):
        raise HTTPException(status_code=422,detail="Invalid decision status")
    row=connection.execute("insert into public.decisions(team_id,author_id,title,body,status) values (%s,%s,%s,%s,%s) returning id::text,title,body,status,created_at,updated_at",(team_id,user.id,body.title.strip(),body.body.strip(),body.status)).fetchone()
    author=connection.execute(
        """
        select p.public_id::text,p.anonymous_name,
               coalesce(case when t.status='active' and pp.share_full_name_with_team
                             then nullif(btrim(pp.full_name),'') end,p.anonymous_name) as author_name
        from public.profiles p join public.teams t on t.id=%s
        left join public.private_profiles pp on pp.user_id=p.user_id
        where p.user_id=%s
        """,
        (team_id,user.id),
    ).fetchone()
    return {**row,"author_public_id":author["public_id"],"author_name":author["author_name"]}


@router.patch("/decisions/{decision_id}", response_model=DecisionResponse)
def update_decision(
    decision_id: UUID,
    body: DecisionUpdate,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    decision=connection.execute("select team_id,author_id,status from public.decisions where id=%s and removed_at is null",(decision_id,)).fetchone()
    if decision is None:
        raise HTTPException(status_code=404,detail="Decision not found")
    _require_team_member(connection,decision["team_id"],user.id)
    if decision["author_id"] != user.id:
        _require_team_member(connection,decision["team_id"],user.id,leader=True)
    changes=body.model_dump(exclude_unset=True)
    if changes.get("status") not in (None,"undecided","decided"):
        raise HTTPException(status_code=422,detail="Invalid decision status")
    if decision["status"] == "decided" and changes.get("status") == "undecided":
        _require_decision_removal_permission(connection, decision["team_id"])
    fields=[]; values=[]
    for name,value in changes.items():
        fields.append(f"{name}=%s")
        values.append(value.strip() if isinstance(value,str) else value)
    if fields:
        values.append(decision_id)
        connection.execute(f"update public.decisions set {', '.join(fields)},updated_at=now() where id=%s",tuple(values))
    row=connection.execute(
        """
        select d.id::text,d.title,d.body,d.status,p.public_id::text as author_public_id,
               coalesce(case when t.status='active' and pp.share_full_name_with_team
                             then nullif(btrim(pp.full_name),'') end,p.anonymous_name) as author_name,
               d.created_at,d.updated_at
        from public.decisions d join public.profiles p on p.user_id=d.author_id
        join public.teams t on t.id=d.team_id
        left join public.private_profiles pp on pp.user_id=d.author_id
        where d.id=%s
        """,
        (decision_id,),
    ).fetchone()
    return row


@router.delete("/decisions/{decision_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_decision(
    decision_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> None:
    decision = connection.execute(
        "select team_id from public.decisions where id=%s and removed_at is null", (decision_id,)
    ).fetchone()
    if decision is None:
        raise HTTPException(status_code=404, detail="Decision not found")
    _require_team_member(connection, decision["team_id"], user.id)
    _require_decision_removal_permission(connection, decision["team_id"])
    connection.execute(
        "update public.decisions set removed_at=now(),removed_by=%s,updated_at=now() "
        "where id=%s and removed_at is null", (user.id, decision_id),
    )


def _require_decision_removal_permission(connection: Connection, team_id: UUID) -> None:
    allowed = connection.execute(
        "select spark_rls.can_remove_team_decision(%s) as allowed", (team_id,),
    ).fetchone()["allowed"]
    if not allowed:
        raise HTTPException(status_code=403, detail="アイデアの投稿者だけが決定事項を取り消せます。")


@router.get("/me/skills", response_model=list[UserSkill])
def my_skills(
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> list[dict]:
    return connection.execute("select s.name,s.slug,us.level from public.user_skills us join public.skills s on s.id=us.skill_id where us.user_id=%s order by s.name",(user.id,)).fetchall()


@router.put("/me/skills", response_model=list[UserSkill])
def update_skills(
    skills: list[SkillInput],
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> list[dict]:
    if len(skills)>50:
        raise HTTPException(status_code=422,detail="At most 50 skills can be set")
    connection.execute("delete from public.user_skills where user_id=%s",(user.id,))
    for entry in skills:
        name=entry.name.strip()
        slug=name.casefold().replace(" ","-")
        if not slug or len(slug)>100:
            raise HTTPException(status_code=422,detail="Invalid skill name")
        row=connection.execute("select id from public.skills where name=%s",(name,)).fetchone()
        if row is None:
            row=connection.execute("insert into public.skills(name,slug) values (%s,%s) on conflict do nothing returning id",(name,slug)).fetchone()
        if row is None:
            row=connection.execute("select id from public.skills where name=%s",(name,)).fetchone()
        if row is None:
            raise HTTPException(status_code=422,detail="Skill name conflicts with an existing skill")
        connection.execute("insert into public.user_skills(user_id,skill_id,level) values (%s,%s,%s) on conflict(user_id,skill_id) do update set level=excluded.level",(user.id,row["id"],entry.level))
    return my_skills(user,connection)


@router.get("/teams/{team_id}/requirements", response_model=list[RequirementResponse])
def list_requirements(
    team_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> list[dict]:
    _require_team_member(connection,team_id,user.id,active=False)
    return connection.execute("select r.id::text,r.skill_id::text,r.title,r.description,r.required,p.public_id::text as created_by,r.created_at from public.requirements r join public.profiles p on p.user_id=r.created_by where r.team_id=%s order by r.created_at",(team_id,)).fetchall()


@router.post("/teams/{team_id}/requirements", response_model=RequirementResponse, status_code=status.HTTP_201_CREATED)
def create_requirement(
    team_id: UUID,
    body: RequirementInput,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    _require_team_member(connection,team_id,user.id)
    row=connection.execute("insert into public.requirements(team_id,skill_id,title,description,required,created_by) values (%s,%s,%s,%s,%s,%s) returning id::text,skill_id::text,title,description,required,created_at",(team_id,body.skill_id,body.title.strip(),body.description.strip(),body.required,user.id)).fetchone()
    author=connection.execute("select public_id::text from public.profiles where user_id=%s",(user.id,)).fetchone()
    return {**row,"created_by":author["public_id"]}


@router.get("/teams/{team_id}/technologies", response_model=list[TechnologyResponse])
def list_technologies(
    team_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> list[dict]:
    _require_team_member(connection,team_id,user.id,active=False)
    return connection.execute("select x.id::text,x.category,x.technology,x.notes,x.status,p.public_id::text as created_by,x.created_at,x.updated_at from public.technology_selections x join public.profiles p on p.user_id=x.created_by where x.team_id=%s order by x.created_at desc",(team_id,)).fetchall()


@router.post("/teams/{team_id}/technologies", response_model=TechnologyResponse, status_code=status.HTTP_201_CREATED)
def create_technology(
    team_id: UUID,
    body: TechnologyInput,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    _require_team_member(connection,team_id,user.id)
    if body.status not in ("candidate","selected","rejected"):
        raise HTTPException(status_code=422,detail="Invalid technology status")
    row=connection.execute("insert into public.technology_selections(team_id,category,technology,notes,status,created_by) values (%s,%s,%s,%s,%s,%s) returning id::text,category,technology,notes,status,created_at,updated_at",(team_id,body.category.strip(),body.technology.strip(),body.notes.strip(),body.status,user.id)).fetchone()
    author=connection.execute("select public_id::text from public.profiles where user_id=%s",(user.id,)).fetchone()
    return {**row,"created_by":author["public_id"]}


@router.patch("/technologies/{technology_id}", response_model=TechnologyResponse)
def update_technology(
    technology_id: UUID,
    body: TechnologyUpdate,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    row=connection.execute("select team_id from public.technology_selections where id=%s",(technology_id,)).fetchone()
    if row is None:
        raise HTTPException(status_code=404,detail="Technology selection not found")
    _require_team_member(connection,row["team_id"],user.id)
    changes=body.model_dump(exclude_unset=True)
    if changes.get("status") not in (None,"candidate","selected","rejected"):
        raise HTTPException(status_code=422,detail="Invalid technology status")
    fields=[]; values=[]
    for key,value in changes.items():
        fields.append(f"{key}=%s"); values.append(value.strip() if isinstance(value,str) else value)
    if fields:
        values.append(technology_id)
        connection.execute(f"update public.technology_selections set {', '.join(fields)} where id=%s",tuple(values))
    return connection.execute("select x.id::text,x.category,x.technology,x.notes,x.status,p.public_id::text as created_by,x.created_at,x.updated_at from public.technology_selections x join public.profiles p on p.user_id=x.created_by where x.id=%s",(technology_id,)).fetchone()
