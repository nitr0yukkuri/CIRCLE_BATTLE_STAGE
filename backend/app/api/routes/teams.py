from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from app.core.db_types import Connection

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.database import get_authenticated_db_connection
from app.core.pagination import decode_cursor, encode_cursor
from app.services.notifications import enqueue_notification
from app.services.public_skills import public_skill_names_sql

router = APIRouter(tags=["teams"])


class ApplicationCreate(BaseModel):
    message: str = Field(default="", max_length=1000)


class ApplicationResponse(BaseModel):
    id: str
    idea_id: str
    user_public_id: str
    user_name: str
    user_skills: list[str] = Field(default_factory=list)
    message: str
    status: str
    created_at: datetime


class MyApplicationResponse(BaseModel):
    id: str
    idea_id: str
    idea_title: str
    message: str
    status: str
    created_at: datetime


class InvitationCreate(BaseModel):
    invitee_public_id: UUID
    message: str = Field(default="", max_length=1000)


class ProposalInvitationCreate(BaseModel):
    message: str = Field(default="", max_length=1000)


class ProposalInvitationStatus(BaseModel):
    target_id: str
    message: str


class InvitationResponse(BaseModel):
    id: str
    team_id: str
    idea_title: str
    inviter_name: str
    message: str
    status: str
    created_at: datetime


class TeamMessagePreview(BaseModel):
    sender_name: str
    body: str
    created_at: datetime
    deleted: bool


class TeamSummary(BaseModel):
    id: str
    idea_id: str
    idea_title: str
    idea_description: str
    idea_background: str | None
    idea_tags: list[str]
    idea_image_positions: list[int]
    leader_public_id: str
    status: str
    member_count: int
    max_members: int
    created_at: datetime
    latest_message: TeamMessagePreview | None = None


class TeamMember(BaseModel):
    public_id: str
    anonymous_name: str
    avatar_path: str | None
    username: str | None
    full_name: str | None
    department: str | None
    role: str
    joined_at: datetime


class TeamDetail(TeamSummary):
    members: list[TeamMember]
    can_remove_decisions: bool
    can_generate_final_summary: bool
    can_delete_team: bool


class LeaderTransfer(BaseModel):
    member_public_id: UUID


class LeaveTeamRequest(BaseModel):
    new_leader_public_id: UUID | None = None


class RecruitmentUpdate(BaseModel):
    open: bool
    max_members: int = Field(ge=2, le=30)
    title: str = Field(default="新しいメンバー募集", min_length=1, max_length=100)
    description: str = Field(default="", max_length=2000)
    open_positions: int = Field(default=1, ge=1, le=30)


def _lock_idea(connection: Connection, idea_id: UUID) -> dict:
    idea = connection.execute(
        "select id,author_id,title,status,visibility,max_members,deleted_at from public.ideas where id=%s for update",
        (idea_id,),
    ).fetchone()
    if idea is None:
        raise HTTPException(status_code=404, detail="Idea not found")
    return idea


def _require_idea_owner(connection: Connection, idea_id: UUID, user_id: UUID) -> dict:
    idea = connection.execute(
        "select id,author_id,title,status,visibility,max_members,deleted_at from public.ideas where id=%s",
        (idea_id,),
    ).fetchone()
    if idea is None or idea["deleted_at"] is not None:
        raise HTTPException(status_code=404, detail="Idea not found")
    team = connection.execute("select leader_id from public.teams where idea_id=%s and status='active'", (idea_id,)).fetchone()
    if idea["author_id"] != user_id and (team is None or team["leader_id"] != user_id):
        raise HTTPException(status_code=403, detail="Only the idea owner can manage applications")
    return idea


def _team_summary(connection: Connection, team_id: UUID) -> dict:
    row = connection.execute(
        """
        select t.id::text as id,t.idea_id::text as idea_id,i.title as idea_title,
               i.description as idea_description,i.background as idea_background,
               coalesce((select array_agg(distinct tag.name order by tag.name)
                         from public.idea_tags idea_tag join public.tags tag on tag.id=idea_tag.tag_id
                         where idea_tag.idea_id=i.id),'{}') as idea_tags,
               coalesce((select array_agg(image.position order by image.position)
                         from public.idea_images image where image.idea_id=i.id),'{}') as idea_image_positions,
               lp.public_id::text as leader_public_id,t.status,t.created_at,i.max_members,
               count(m.user_id)::int as member_count
        from public.teams t join public.ideas i on i.id=t.idea_id
        join public.profiles lp on lp.user_id=t.leader_id
        left join public.team_members m on m.team_id=t.id and m.left_at is null
        where t.id=%s group by t.id,i.id,lp.public_id
        """,
        (team_id,),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Team not found")
    return row


def _require_team_member(connection: Connection, team_id: UUID, user_id: UUID, *, leader: bool = False, active: bool = True) -> dict:
    team = connection.execute(
        "select id,idea_id,leader_id,status from public.teams where id=%s",
        (team_id,),
    ).fetchone()
    if team is None:
        raise HTTPException(status_code=404, detail="Team not found")
    member = connection.execute(
        "select exists(select 1 from public.team_members where team_id=%s and user_id=%s and left_at is null) as yes",
        (team_id,user_id),
    ).fetchone()["yes"]
    if not member:
        raise HTTPException(status_code=403, detail="Team membership is required")
    if leader and team["leader_id"] != user_id:
        raise HTTPException(status_code=403, detail="Team leader permission is required")
    if active and team["status"] != "active":
        raise HTTPException(status_code=409, detail="This team is read-only")
    return team


@router.post("/ideas/{idea_id}/applications", response_model=ApplicationResponse, status_code=status.HTTP_201_CREATED)
def apply_to_idea(
    idea_id: UUID,
    body: ApplicationCreate,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    idea = connection.execute(
        "select author_id,title,status,visibility,deleted_at from public.ideas where id=%s",
        (idea_id,),
    ).fetchone()
    if idea is None or idea["deleted_at"] is not None:
        raise HTTPException(status_code=404, detail="Idea not found")
    if idea["author_id"] == user.id:
        raise HTTPException(status_code=409, detail="The idea owner cannot apply to their own idea")
    if idea["visibility"] != "public" or idea["status"] != "recruiting":
        raise HTTPException(status_code=409, detail="This idea is not recruiting")
    blocked = connection.execute(
        "select exists(select 1 from public.blocks where (blocker_id=%s and blocked_id=%s) or (blocker_id=%s and blocked_id=%s)) as yes",
        (user.id,idea["author_id"],idea["author_id"],user.id),
    ).fetchone()["yes"]
    if blocked:
        raise HTTPException(status_code=404, detail="Idea not found")
    prior = connection.execute("select status from public.applications where idea_id=%s and user_id=%s", (idea_id,user.id)).fetchone()
    should_notify = prior is None or prior["status"] in ("rejected", "withdrawn")
    row = connection.execute(
        """
        insert into public.applications(idea_id,user_id,message) values (%s,%s,%s)
        on conflict (idea_id,user_id) do update set message=excluded.message,status='pending',created_at=now(),decided_at=null
          where public.applications.status in ('rejected','withdrawn')
        returning id::text,idea_id::text,user_id,message,status,created_at
        """,
        (idea_id,user.id,body.message.strip()),
    ).fetchone()
    if row is None:
        existing = connection.execute("select id::text,idea_id::text,user_id,message,status,created_at from public.applications where idea_id=%s and user_id=%s", (idea_id,user.id)).fetchone()
        if existing["status"] == "pending":
            row = existing
        else:
            raise HTTPException(status_code=409, detail="Application could not be reopened")
    applicant = connection.execute(
        f"""
        select p.public_id::text,p.anonymous_name,{public_skill_names_sql("p.user_id")} as user_skills
        from public.profiles p where p.user_id=%s
        """,
        (user.id,),
    ).fetchone()
    if should_notify and row["status"] == "pending":
        enqueue_notification(connection,user_id=str(idea["author_id"]),kind="application",title="新しい参加希望",body=f"{applicant['anonymous_name']}さんから参加申請が届きました。",reference_type="idea",reference_id=str(idea_id))
    return {"id":row["id"],"idea_id":row["idea_id"],"user_public_id":applicant["public_id"],"user_name":applicant["anonymous_name"],"user_skills":applicant["user_skills"],"message":row["message"],"status":row["status"],"created_at":row["created_at"]}


@router.get("/me/applications", response_model=list[MyApplicationResponse])
def my_applications(
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> list[dict]:
    return connection.execute(
        """
        select a.id::text, a.idea_id::text, i.title as idea_title,
               a.message, a.status, a.created_at
        from public.applications a
        join public.ideas i on i.id = a.idea_id
        where a.user_id = %s
        order by a.created_at desc, a.id desc
        limit 100
        """,
        (user.id,),
    ).fetchall()


@router.get("/ideas/{idea_id}/applications", response_model=list[ApplicationResponse])
def list_applications(
    idea_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> list[dict]:
    _require_idea_owner(connection,idea_id,user.id)
    return connection.execute(
        f"""
        select a.id::text as id,a.idea_id::text as idea_id,p.public_id::text as user_public_id,
               p.anonymous_name as user_name,a.message,a.status,a.created_at,
               {public_skill_names_sql("a.user_id")} as user_skills
        from public.applications a join public.profiles p on p.user_id=a.user_id
        where a.idea_id=%s order by a.created_at desc
        """,
        (idea_id,),
    ).fetchall()


@router.post("/applications/{application_id}/approve", response_model=TeamSummary)
def approve_application(
    application_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    app = connection.execute("select idea_id,user_id,status from public.applications where id=%s", (application_id,)).fetchone()
    if app is None:
        raise HTTPException(status_code=404, detail="Application not found")
    idea = _lock_idea(connection,app["idea_id"])
    app = connection.execute("select idea_id,user_id,status from public.applications where id=%s", (application_id,)).fetchone()
    if app is None:
        raise HTTPException(status_code=404, detail="Application not found")
    existing_team = connection.execute("select leader_id,status from public.teams where idea_id=%s", (app["idea_id"],)).fetchone()
    expected_approver = existing_team["leader_id"] if existing_team else idea["author_id"]
    if expected_approver != user.id:
        raise HTTPException(status_code=403, detail="Only the idea owner or current team leader can approve applications")
    if app["status"] != "pending":
        raise HTTPException(status_code=409, detail="Application is no longer pending")
    if idea["visibility"] != "public" or idea["status"] != "recruiting" or idea["deleted_at"] is not None:
        raise HTTPException(status_code=409, detail="This idea is not recruiting")
    if existing_team:
        team = connection.execute(
            "select id,leader_id,status from public.teams where idea_id=%s", (app["idea_id"],)
        ).fetchone()
    else:
        team = connection.execute(
            "insert into public.teams(idea_id,leader_id) values (%s,%s) returning id,leader_id,status",
            (app["idea_id"],user.id),
        ).fetchone()
    if team["leader_id"] != user.id or team["status"] != "active":
        raise HTTPException(status_code=409, detail="The existing team cannot accept members")
    leader_membership = connection.execute(
        "update public.team_members set left_at=null,joined_at=case when left_at is not null then now() else joined_at end,role='leader' where team_id=%s and user_id=%s",
        (team["id"],user.id),
    )
    if leader_membership.rowcount == 0:
        connection.execute(
            "insert into public.team_members(team_id,user_id,role) values (%s,%s,'leader')",
            (team["id"],user.id),
        )
    count = connection.execute("select count(*)::int as n from public.team_members where team_id=%s and left_at is null", (team["id"],)).fetchone()["n"]
    if count >= idea["max_members"]:
        raise HTTPException(status_code=409, detail="Team is already full")
    existing_membership = connection.execute(
        "select left_at from public.team_members where team_id=%s and user_id=%s",
        (team["id"],app["user_id"]),
    ).fetchone()
    if existing_membership is None:
        connection.execute(
            "insert into public.team_members(team_id,user_id,role) values (%s,%s,'member')",
            (team["id"],app["user_id"]),
        )
    elif existing_membership["left_at"] is not None:
        connection.execute(
            "update public.team_members set left_at=null,joined_at=now(),role='member' where team_id=%s and user_id=%s",
            (team["id"],app["user_id"]),
        )
    count = connection.execute("select count(*)::int as n from public.team_members where team_id=%s and left_at is null", (team["id"],)).fetchone()["n"]
    connection.execute("update public.applications set status='approved',decided_at=now() where id=%s and status='pending'", (application_id,))
    connection.execute("select spark_rls.close_team_idea_if_full(%s)", (team["id"],))
    enqueue_notification(connection,user_id=str(app["user_id"]),kind="approval",title="参加申請が承認されました",body=f"「{idea['title']}」のチームに参加しました。",reference_type="team",reference_id=str(team["id"]))
    return _team_summary(connection,team["id"])


@router.post("/applications/{application_id}/reject", status_code=status.HTTP_204_NO_CONTENT)
def reject_application(
    application_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> None:
    app = connection.execute("select idea_id,status,user_id from public.applications where id=%s", (application_id,)).fetchone()
    if app is None:
        raise HTTPException(status_code=404, detail="Application not found")
    _require_idea_owner(connection,app["idea_id"],user.id)
    if app["status"] != "pending":
        raise HTTPException(status_code=409, detail="Application is no longer pending")
    connection.execute("update public.applications set status='rejected',decided_at=now() where id=%s", (application_id,))


@router.delete("/applications/{application_id}", status_code=status.HTTP_204_NO_CONTENT)
def withdraw_application(
    application_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> None:
    row = connection.execute("update public.applications set status='withdrawn',decided_at=now() where id=%s and user_id=%s and status='pending' returning id", (application_id,user.id)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Pending application not found")


@router.post("/teams/{team_id}/invitations", response_model=InvitationResponse, status_code=status.HTTP_201_CREATED)
def create_invitation(
    team_id: UUID,
    body: InvitationCreate,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    team = _require_team_member(connection,team_id,user.id,leader=True)
    target = connection.execute("select user_id,anonymous_name from public.profiles where public_id=%s", (body.invitee_public_id,)).fetchone()
    if target is None:
        raise HTTPException(status_code=404, detail="User not found")
    if target["user_id"] == user.id:
        raise HTTPException(status_code=409, detail="You cannot invite yourself")
    member = connection.execute("select exists(select 1 from public.team_members where team_id=%s and user_id=%s and left_at is null) as yes", (team_id,target["user_id"])).fetchone()["yes"]
    if member:
        raise HTTPException(status_code=409, detail="User is already a team member")
    idea_limits=connection.execute("select i.max_members,(select count(*)::int from public.team_members m where m.team_id=t.id and m.left_at is null) as member_count from public.teams t join public.ideas i on i.id=t.idea_id where t.id=%s",(team_id,)).fetchone()
    if idea_limits["member_count"] >= idea_limits["max_members"]:
        raise HTTPException(status_code=409,detail="Team is full")
    blocked=connection.execute("select exists(select 1 from public.blocks where (blocker_id=%s and blocked_id=%s) or (blocker_id=%s and blocked_id=%s)) as yes",(user.id,target["user_id"],target["user_id"],user.id)).fetchone()["yes"]
    if blocked:
        raise HTTPException(status_code=404,detail="User not found")
    pending=connection.execute("select id from public.invitations where team_id=%s and invitee_id=%s and status='pending'",(team_id,target["user_id"])).fetchone()
    if pending:
        raise HTTPException(status_code=409,detail="A pending invitation already exists")
    inviter = connection.execute("select anonymous_name from public.profiles where user_id=%s", (user.id,)).fetchone()
    invite = connection.execute(
        "insert into public.invitations(team_id,invitee_id,inviter_id,message) values (%s,%s,%s,%s) returning id::text,status,created_at,message",
        (team_id,target["user_id"],user.id,body.message.strip()),
    ).fetchone()
    idea = connection.execute("select title from public.ideas where id=%s", (team["idea_id"],)).fetchone()
    enqueue_notification(connection,user_id=str(target["user_id"]),kind="invitation",title="チームへの招待が届きました",body=f"{inviter['anonymous_name']}さんから「{idea['title']}」に招待されました。",reference_type="invitation",reference_id=invite["id"])
    return {**invite,"team_id":str(team_id),"idea_title":idea["title"],"inviter_name":inviter["anonymous_name"]}



def _proposal_invitation_target(connection: Connection, idea_id: UUID, target_id: UUID) -> dict:
    target = connection.execute(
        """
        select target.author_id
        from (
            select p.id, p.idea_id, p.author_id from public.proposals p
            union all
            select r.id, p.idea_id, r.author_id
            from public.proposal_replies r
            join public.proposals p on p.id = r.proposal_id
        ) target
        where target.idea_id=%s and target.id=%s
        """,
        (idea_id, target_id),
    ).fetchone()
    if target is None:
        raise HTTPException(status_code=404, detail="Proposal not found")
    return target


@router.get("/ideas/{idea_id}/proposal-invitations", response_model=list[ProposalInvitationStatus])
def proposal_invitations(
    idea_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> list[dict]:
    idea = connection.execute(
        "select author_id from public.ideas where id=%s and deleted_at is null",
        (idea_id,),
    ).fetchone()
    if idea is None:
        raise HTTPException(status_code=404, detail="Idea not found")
    if idea["author_id"] != user.id:
        raise HTTPException(status_code=403, detail="Only the idea owner can view proposal invitations")
    return connection.execute(
        """
        select target.id::text as target_id, invitation.message
        from (
            select p.id, p.idea_id, p.author_id from public.proposals p
            union all
            select r.id, p.idea_id, r.author_id
            from public.proposal_replies r
            join public.proposals p on p.id = r.proposal_id
        ) target
        join public.teams team on team.idea_id=target.idea_id
        join public.invitations invitation
          on invitation.team_id=team.id
         and invitation.invitee_id=target.author_id
         and invitation.inviter_id=%s
         and invitation.status='pending'
        where target.idea_id=%s
        """,
        (user.id, idea_id),
    ).fetchall()


@router.post(
    "/ideas/{idea_id}/proposal-targets/{target_id}/invitation",
    response_model=InvitationResponse,
    status_code=status.HTTP_201_CREATED,
)
def invite_proposal_target(
    idea_id: UUID,
    target_id: UUID,
    body: ProposalInvitationCreate,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    target = _proposal_invitation_target(connection, idea_id, target_id)
    idea = _lock_idea(connection, idea_id)
    if idea["deleted_at"] is not None:
        raise HTTPException(status_code=404, detail="Idea not found")
    if idea["author_id"] != user.id:
        raise HTTPException(status_code=403, detail="Only the idea owner can invite proposal authors")
    if idea["status"] != "recruiting" or idea["visibility"] != "public":
        raise HTTPException(status_code=409, detail="This idea is not accepting invitations")
    invitee_id = target["author_id"]
    if invitee_id == user.id:
        raise HTTPException(status_code=409, detail="You cannot invite yourself")
    blocked = connection.execute(
        "select exists(select 1 from public.blocks where (blocker_id=%s and blocked_id=%s) or (blocker_id=%s and blocked_id=%s)) as yes",
        (user.id, invitee_id, invitee_id, user.id),
    ).fetchone()["yes"]
    if blocked:
        raise HTTPException(status_code=404, detail="Proposal not found")

    team = connection.execute(
        "select id,leader_id,status from public.teams where idea_id=%s for update",
        (idea_id,),
    ).fetchone()
    if team is None:
        team = connection.execute(
            "insert into public.teams(idea_id,leader_id) values (%s,%s) returning id,leader_id,status",
            (idea_id, user.id),
        ).fetchone()
    if team["leader_id"] != user.id:
        raise HTTPException(status_code=403, detail="Only the team leader can invite members")
    if team["status"] != "active":
        raise HTTPException(status_code=409, detail="This team is read-only")

    leader_membership = connection.execute(
        "update public.team_members set left_at=null,joined_at=case when left_at is not null then now() else joined_at end,role='leader' where team_id=%s and user_id=%s",
        (team["id"], user.id),
    )
    if leader_membership.rowcount == 0:
        connection.execute(
            "insert into public.team_members(team_id,user_id,role) values (%s,%s,'leader')",
            (team["id"], user.id),
        )
    member_count = connection.execute(
        "select count(*)::int as n from public.team_members where team_id=%s and left_at is null",
        (team["id"],),
    ).fetchone()["n"]
    pending_count = connection.execute(
        "select count(*)::int as n from public.invitations where team_id=%s and status='pending'",
        (team["id"],),
    ).fetchone()["n"]
    if member_count + pending_count >= idea["max_members"]:
        raise HTTPException(status_code=409, detail="Team is full")
    already_member = connection.execute(
        "select exists(select 1 from public.team_members where team_id=%s and user_id=%s and left_at is null) as yes",
        (team["id"], invitee_id),
    ).fetchone()["yes"]
    if already_member:
        raise HTTPException(status_code=409, detail="User is already a team member")
    pending = connection.execute(
        "select id from public.invitations where team_id=%s and invitee_id=%s and status='pending'",
        (team["id"], invitee_id),
    ).fetchone()
    if pending:
        raise HTTPException(status_code=409, detail="A pending invitation already exists")

    inviter = connection.execute(
        "select anonymous_name from public.profiles where user_id=%s",
        (user.id,),
    ).fetchone()
    invitation = connection.execute(
        "insert into public.invitations(team_id,invitee_id,inviter_id,message) values (%s,%s,%s,%s) returning id::text,status,created_at,message",
        (team["id"], invitee_id, user.id, body.message.strip()),
    ).fetchone()
    enqueue_notification(
        connection,
        user_id=str(invitee_id),
        kind="invitation",
        title="チームへの招待が届きました",
        body=f"{inviter['anonymous_name']}さんから「{idea['title']}」に招待されました。",
        reference_type="invitation",
        reference_id=invitation["id"],
    )
    return {
        **invitation,
        "team_id": str(team["id"]),
        "idea_title": idea["title"],
        "inviter_name": inviter["anonymous_name"],
    }


@router.delete(
    "/ideas/{idea_id}/proposal-targets/{target_id}/invitation",
    status_code=status.HTTP_204_NO_CONTENT,
)
def cancel_proposal_invitation(
    idea_id: UUID,
    target_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> None:
    target = _proposal_invitation_target(connection, idea_id, target_id)
    idea = _lock_idea(connection, idea_id)
    if idea["deleted_at"] is not None:
        raise HTTPException(status_code=404, detail="Idea not found")
    if idea["author_id"] != user.id:
        raise HTTPException(status_code=403, detail="Only the idea owner can cancel proposal invitations")
    team = connection.execute(
        "select id,leader_id from public.teams where idea_id=%s for update",
        (idea_id,),
    ).fetchone()
    if team is None or team["leader_id"] != user.id:
        raise HTTPException(status_code=404, detail="Pending invitation not found")
    cancelled = connection.execute(
        "update public.invitations set status='cancelled',decided_at=now() where team_id=%s and invitee_id=%s and inviter_id=%s and status='pending' returning id",
        (team["id"], target["author_id"], user.id),
    ).fetchone()
    if cancelled is None:
        raise HTTPException(status_code=404, detail="Pending invitation not found")


@router.get("/me/invitations", response_model=list[InvitationResponse])
def my_invitations(
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> list[dict]:
    return connection.execute(
        """
        select id::text,team_id::text,idea_title,inviter_name,message,status,created_at
        from spark_rls.pending_invitations() order by created_at desc
        """,
    ).fetchall()


@router.post("/invitations/{invitation_id}/accept", response_model=TeamSummary)
def accept_invitation(
    invitation_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    invite = connection.execute("select team_id,status from public.invitations where id=%s and invitee_id=%s", (invitation_id,user.id)).fetchone()
    if invite is None:
        raise HTTPException(status_code=404, detail="Invitation not found")
    if invite["status"] != "pending":
        raise HTTPException(status_code=409, detail="Invitation is no longer pending")
    team = connection.execute(
        "select * from spark_rls.lock_pending_invitation(%s)", (invitation_id,)
    ).fetchone()
    if team is None or team["team_status"] != "active" or team["deleted_at"] is not None:
        raise HTTPException(status_code=409, detail="This invitation is no longer available")
    if team["member_count"] >= team["max_members"]:
        raise HTTPException(status_code=409, detail="Team is full")
    already_member = connection.execute(
        "select 1 from public.team_members where team_id=%s and user_id=%s and left_at is null",
        (invite["team_id"],user.id),
    ).fetchone()
    if already_member:
        raise HTTPException(status_code=409, detail="You are already a team member")
    connection.execute("insert into public.team_members(team_id,user_id,role) values (%s,%s,'member') on conflict(team_id,user_id) do update set left_at=null,joined_at=now(),role='member'", (invite["team_id"],user.id))
    connection.execute("update public.invitations set status='accepted',decided_at=now() where id=%s and status='pending'", (invitation_id,))
    connection.execute("select spark_rls.close_team_idea_if_full(%s)", (invite["team_id"],))
    enqueue_notification(connection,user_id=str(team["leader_id"]),kind="approval",title="招待が承認されました",body=f"「{team['idea_title']}」にメンバーが参加しました。",reference_type="team",reference_id=str(invite["team_id"]))
    return _team_summary(connection,invite["team_id"])


@router.post("/invitations/{invitation_id}/decline", status_code=status.HTTP_204_NO_CONTENT)
def decline_invitation(
    invitation_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> None:
    row = connection.execute("update public.invitations set status='declined',decided_at=now() where id=%s and invitee_id=%s and status='pending' returning id", (invitation_id,user.id)).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Pending invitation not found")


@router.delete("/invitations/{invitation_id}", status_code=status.HTTP_204_NO_CONTENT)
def cancel_invitation(
    invitation_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> None:
    row = connection.execute(
        """
        update public.invitations v set status='cancelled',decided_at=now()
        where v.id=%s and v.status='pending' and exists (
          select 1 from public.teams t where t.id=v.team_id and t.leader_id=%s and t.status='active'
        ) returning v.id
        """,
        (invitation_id,user.id),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="Pending invitation not found")


@router.get("/me/teams", response_model=list[TeamSummary])
def my_teams(
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> list[dict]:
    return connection.execute(
        """
        select t.id::text as id,t.idea_id::text as idea_id,i.title as idea_title,
               i.description as idea_description,i.background as idea_background,
               coalesce((select array_agg(distinct tag.name order by tag.name)
                         from public.idea_tags idea_tag join public.tags tag on tag.id=idea_tag.tag_id
                         where idea_tag.idea_id=i.id),'{}') as idea_tags,
               coalesce((select array_agg(image.position order by image.position)
                         from public.idea_images image where image.idea_id=i.id),'{}') as idea_image_positions,
               lp.public_id::text as leader_public_id,t.status,t.created_at,i.max_members,
               count(m.user_id)::int as member_count,preview.message as latest_message
        from public.teams t join public.team_members mine on mine.team_id=t.id and mine.user_id=%s and mine.left_at is null
        join public.ideas i on i.id=t.idea_id join public.profiles lp on lp.user_id=t.leader_id
        left join public.team_members m on m.team_id=t.id and m.left_at is null
        left join lateral (
          select jsonb_build_object(
            'sender_name',coalesce(case when t.status='active' and pp.share_full_name_with_team
              then nullif(btrim(pp.full_name),'') end,p.anonymous_name),
            'body',case when msg.deleted_at is null then msg.body else 'メッセージを削除しました' end,
            'created_at',msg.created_at,'deleted',msg.deleted_at is not null
          ) as message
          from public.messages msg join public.profiles p on p.user_id=msg.sender_id
          left join public.private_profiles pp on pp.user_id=msg.sender_id
          where msg.team_id=t.id order by msg.created_at desc,msg.id desc limit 1
        ) preview on true
        group by t.id,i.id,lp.public_id,preview.message order by t.created_at desc
        """,
        (user.id,),
    ).fetchall()


@router.get("/teams/{team_id}", response_model=TeamDetail)
def get_team(
    team_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    team = _require_team_member(connection,team_id,user.id,active=False)
    summary = _team_summary(connection,team_id)
    members = connection.execute(
        """
        select p.public_id::text as public_id,p.anonymous_name,p.avatar_path,
               pp.username,
               case when pp.share_full_name_with_team then pp.full_name else null end as full_name,
               case when pp.share_department_with_team then pp.department else null end as department,
               m.role,m.joined_at
        from public.team_members m join public.profiles p on p.user_id=m.user_id
        join public.private_profiles pp on pp.user_id=m.user_id
        where m.team_id=%s and m.left_at is null order by (m.role='leader') desc,m.joined_at
        """,
        (team_id,),
    ).fetchall()
    can_remove = connection.execute(
        "select spark_rls.can_remove_team_decision(%s) as allowed", (team_id,),
    ).fetchone()["allowed"]
    can_generate = connection.execute(
        "select spark_rls.can_generate_team_final_summary(%s) as allowed", (team_id,),
    ).fetchone()["allowed"]
    can_delete = connection.execute(
        "select spark_rls.can_delete_team(%s) as allowed", (team_id,),
    ).fetchone()["allowed"]
    return {**summary,"members":members,"can_remove_decisions":can_remove,
            "can_generate_final_summary":can_generate,"can_delete_team":can_delete}


@router.post("/teams/{team_id}/leader", response_model=TeamDetail)
def transfer_leadership(
    team_id: UUID,
    body: LeaderTransfer,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    _lock_membership_change(connection, team_id)
    team = _require_team_member(connection,team_id,user.id,leader=True)
    new_leader = connection.execute("select user_id from public.profiles where public_id=%s", (body.member_public_id,)).fetchone()
    if new_leader is None or new_leader["user_id"] == user.id:
        raise HTTPException(status_code=422, detail="Select another active team member")
    member = connection.execute("select exists(select 1 from public.team_members where team_id=%s and user_id=%s and left_at is null) as yes", (team_id,new_leader["user_id"])).fetchone()["yes"]
    if not member:
        raise HTTPException(status_code=404, detail="Team member not found")
    connection.execute("update public.team_members set role='leader' where team_id=%s and user_id=%s", (team_id,new_leader["user_id"]))
    connection.execute("update public.teams set leader_id=%s where id=%s and leader_id=%s", (new_leader["user_id"],team_id,user.id))
    connection.execute("update public.team_members set role='member' where team_id=%s and user_id=%s", (team_id,user.id))
    return get_team(team_id,user,connection)


def _lock_membership_change(connection: Connection, team_id: UUID) -> None:
    locked = connection.execute(
        "select spark_rls.lock_team_membership_change(%s) as locked", (team_id,),
    ).fetchone()["locked"]
    if not locked:
        raise HTTPException(status_code=404, detail="Team not found")


@router.post("/teams/{team_id}/leave", status_code=status.HTTP_204_NO_CONTENT)
def leave_team(
    team_id: UUID,
    body: LeaveTeamRequest | None = None,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> None:
    _lock_membership_change(connection, team_id)
    _require_team_member(connection,team_id,user.id)
    can_delete = connection.execute(
        "select spark_rls.can_delete_team(%s) as allowed", (team_id,),
    ).fetchone()["allowed"]
    if can_delete:
        raise HTTPException(status_code=409, detail="アイデア投稿者とリーダーは退出できません。グループを削除してください。")
    connection.execute("update public.team_members set left_at=now() where team_id=%s and user_id=%s and left_at is null", (team_id,user.id))


@router.delete("/teams/{team_id}", status_code=status.HTTP_204_NO_CONTENT)
@router.post("/teams/{team_id}/dissolve", status_code=status.HTTP_204_NO_CONTENT)
def delete_team(
    team_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> None:
    result = connection.execute(
        "select spark_rls.delete_team_as_owner(%s) as result", (team_id,),
    ).fetchone()["result"]
    if result == "not_found":
        raise HTTPException(status_code=404, detail="Team not found")
    if result != "deleted":
        raise HTTPException(status_code=403, detail="グループを削除できるのはアイデア投稿者またはリーダーです。")


@router.put("/teams/{team_id}/recruitment", response_model=TeamSummary)
def update_recruitment(
    team_id: UUID,
    body: RecruitmentUpdate,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    team = _require_team_member(connection,team_id,user.id,leader=True)
    idea = _lock_idea(connection,team["idea_id"])
    count = connection.execute("select count(*)::int as n from public.team_members where team_id=%s and left_at is null", (team_id,)).fetchone()["n"]
    if body.max_members < count or (body.open and body.open_positions > body.max_members-count):
        raise HTTPException(status_code=409, detail="Member limit cannot be lower than the current team size")
    connection.execute("update public.ideas set max_members=%s,status=%s,visibility='public' where id=%s", (body.max_members,"recruiting" if body.open else "closed",team["idea_id"]))
    existing = connection.execute("select id from public.recruitments where team_id=%s and status='open' order by created_at desc limit 1", (team_id,)).fetchone()
    if body.open:
        if existing:
            connection.execute("update public.recruitments set title=%s,description=%s,open_positions=%s,updated_at=now() where id=%s", (body.title,body.description,body.open_positions,existing["id"]))
        else:
            connection.execute("insert into public.recruitments(team_id,title,description,open_positions,created_by) values (%s,%s,%s,%s,%s)", (team_id,body.title,body.description,body.open_positions,user.id))
    elif existing:
        connection.execute("update public.recruitments set status='closed',updated_at=now() where id=%s", (existing["id"],))
    return _team_summary(connection,team_id)
