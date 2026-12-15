from datetime import datetime
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from app.core.db_types import Connection

from app.api.routes.teams import _require_team_member
from app.core.auth import AuthenticatedUser, get_current_user
from app.core.database import get_authenticated_db_connection

router=APIRouter(tags=["safety and support"])


class BlockedUser(BaseModel):
    public_id: str
    anonymous_name: str
    avatar_path: str|None
    created_at: datetime


class ReportCreate(BaseModel):
    target_type: Literal["idea","user","proposal","message"]
    target_id: UUID
    reason: str=Field(min_length=1,max_length=1000)


class ReportResponse(BaseModel):
    id: str
    target_type: str
    status: str
    created_at: datetime


class InquiryCreate(BaseModel):
    subject: str=Field(min_length=1,max_length=160)
    body: str=Field(min_length=1,max_length=5000)


class InquiryResponse(BaseModel):
    id: str
    subject: str
    body: str
    status: str
    created_at: datetime
    updated_at: datetime


class TermsAcceptance(BaseModel):
    terms_version: str=Field(min_length=1,max_length=40)


@router.get("/me/blocks",response_model=list[BlockedUser])
def list_blocks(
    user: AuthenticatedUser=Depends(get_current_user),
    connection: Connection=Depends(get_authenticated_db_connection, scope="function"),
) -> list[dict]:
    return connection.execute(
        "select p.public_id::text as public_id,p.anonymous_name,p.avatar_path,b.created_at from public.blocks b join public.profiles p on p.user_id=b.blocked_id where b.blocker_id=%s order by b.created_at desc",
        (user.id,),
    ).fetchall()


@router.put("/users/{public_id}/block",status_code=status.HTTP_204_NO_CONTENT)
def block_user(
    public_id: UUID,
    user: AuthenticatedUser=Depends(get_current_user),
    connection: Connection=Depends(get_authenticated_db_connection, scope="function"),
) -> None:
    target=connection.execute("select user_id from public.profiles where public_id=%s",(public_id,)).fetchone()
    if target is None:
        raise HTTPException(status_code=404,detail="User not found")
    if target["user_id"]==user.id:
        raise HTTPException(status_code=409,detail="You cannot block yourself")
    connection.execute("insert into public.blocks(blocker_id,blocked_id) values (%s,%s) on conflict do nothing",(user.id,target["user_id"]))


@router.delete("/users/{public_id}/block",status_code=status.HTTP_204_NO_CONTENT)
def unblock_user(
    public_id: UUID,
    user: AuthenticatedUser=Depends(get_current_user),
    connection: Connection=Depends(get_authenticated_db_connection, scope="function"),
) -> None:
    connection.execute("delete from public.blocks where blocker_id=%s and blocked_id=(select user_id from public.profiles where public_id=%s)",(user.id,public_id))


def _resolve_report_target(connection: Connection,body: ReportCreate,user: AuthenticatedUser) -> UUID:
    if body.target_type=="idea":
        target=connection.execute("select id,author_id from public.ideas where id=%s and deleted_at is null",(body.target_id,)).fetchone()
        if target is None:
            raise HTTPException(status_code=404,detail="Idea not found")
        return target["id"]
    if body.target_type=="user":
        target=connection.execute("select user_id from public.profiles where public_id=%s",(body.target_id,)).fetchone()
        if target is None:
            raise HTTPException(status_code=404,detail="User not found")
        if target["user_id"]==user.id:
            raise HTTPException(status_code=409,detail="You cannot report yourself")
        return target["user_id"]
    if body.target_type=="proposal":
        target=connection.execute("select p.id from public.proposals p join public.ideas i on i.id=p.idea_id where p.id=%s and i.deleted_at is null",(body.target_id,)).fetchone()
        if target is None:
            raise HTTPException(status_code=404,detail="Proposal not found")
        return target["id"]
    target=connection.execute("select id,team_id from public.messages where id=%s",(body.target_id,)).fetchone()
    if target is None:
        raise HTTPException(status_code=404,detail="Message not found")
    _require_team_member(connection,target["team_id"],user.id,active=False)
    return target["id"]


@router.post("/reports",response_model=ReportResponse,status_code=status.HTTP_201_CREATED)
def submit_report(
    body: ReportCreate,
    user: AuthenticatedUser=Depends(get_current_user),
    connection: Connection=Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    target_id=_resolve_report_target(connection,body,user)
    row=connection.execute(
        "insert into public.reports(reporter_id,target_type,target_id,reason) values (%s,%s,%s,%s) on conflict(reporter_id,target_type,target_id) do nothing returning id::text,target_type,status,created_at",
        (user.id,body.target_type,target_id,body.reason.strip()),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=409,detail="You already submitted a report for this item")
    return row


@router.get("/me/reports",response_model=list[ReportResponse])
def my_reports(
    user: AuthenticatedUser=Depends(get_current_user),
    connection: Connection=Depends(get_authenticated_db_connection, scope="function"),
) -> list[dict]:
    return connection.execute("select id::text,target_type,status,created_at from public.reports where reporter_id=%s order by created_at desc",(user.id,)).fetchall()


@router.post("/inquiries",response_model=InquiryResponse,status_code=status.HTTP_201_CREATED)
def create_inquiry(
    body: InquiryCreate,
    user: AuthenticatedUser=Depends(get_current_user),
    connection: Connection=Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    if not body.subject.strip() or not body.body.strip():
        raise HTTPException(status_code=422,detail="Subject and message must not be blank")
    return connection.execute("insert into public.inquiries(user_id,subject,body) values (%s,%s,%s) returning id::text,subject,body,status,created_at,updated_at",(user.id,body.subject.strip(),body.body.strip())).fetchone()


@router.get("/me/inquiries",response_model=list[InquiryResponse])
def list_inquiries(
    user: AuthenticatedUser=Depends(get_current_user),
    connection: Connection=Depends(get_authenticated_db_connection, scope="function"),
) -> list[dict]:
    return connection.execute("select id::text,subject,body,status,created_at,updated_at from public.inquiries where user_id=%s order by created_at desc",(user.id,)).fetchall()


@router.get("/inquiries/{inquiry_id}",response_model=InquiryResponse)
def get_inquiry(
    inquiry_id: UUID,
    user: AuthenticatedUser=Depends(get_current_user),
    connection: Connection=Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    row=connection.execute("select id::text,subject,body,status,created_at,updated_at from public.inquiries where id=%s and user_id=%s",(inquiry_id,user.id)).fetchone()
    if row is None:
        raise HTTPException(status_code=404,detail="Inquiry not found")
    return row


@router.put("/terms/acceptance",status_code=status.HTTP_204_NO_CONTENT)
def accept_terms(
    body: TermsAcceptance,
    user: AuthenticatedUser=Depends(get_current_user),
    connection: Connection=Depends(get_authenticated_db_connection, scope="function"),
) -> None:
    connection.execute("insert into public.terms_acceptances(user_id,terms_version) values (%s,%s) on conflict(user_id,terms_version) do nothing",(user.id,body.terms_version.strip()))


@router.get("/terms/acceptance/{terms_version}")
def get_terms_acceptance(
    terms_version: str,
    user: AuthenticatedUser=Depends(get_current_user),
    connection: Connection=Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    row=connection.execute("select terms_version,accepted_at from public.terms_acceptances where user_id=%s and terms_version=%s",(user.id,terms_version)).fetchone()
    return {"accepted":row is not None,"terms_version":terms_version,"accepted_at":row["accepted_at"] if row else None}
