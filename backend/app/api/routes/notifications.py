import ipaddress
from datetime import datetime
from typing import Literal
from urllib.parse import urlsplit
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import AnyHttpUrl, BaseModel, Field
from app.core.db_types import Connection

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.config import get_settings
from app.core.database import get_authenticated_db_connection
from app.core.pagination import decode_cursor, encode_cursor

router = APIRouter(tags=["notifications"])
NotificationKind = Literal["application", "approval", "invitation", "chat_message", "reply"]


class NotificationItem(BaseModel):
    id: str
    kind: NotificationKind
    title: str
    body: str
    reference_type: str | None
    reference_id: str | None
    read_at: datetime | None
    created_at: datetime


class NotificationPage(BaseModel):
    items: list[NotificationItem]
    next_cursor: str | None


class SettingChange(BaseModel):
    kind: NotificationKind
    in_app_enabled: bool
    push_enabled: bool


class SettingsUpdate(BaseModel):
    settings: list[SettingChange] = Field(min_length=1, max_length=5)


class PushSubscriptionInput(BaseModel):
    endpoint: AnyHttpUrl
    p256dh: str = Field(min_length=1, max_length=256)
    auth: str = Field(min_length=1, max_length=256)


class PushSubscriptionResponse(BaseModel):
    id: str
    created_at: datetime


@router.get("/me/notifications", response_model=NotificationPage)
def list_notifications(
    cursor: str | None = Query(default=None, min_length=1, max_length=512),
    limit: int = Query(default=30, ge=1, le=100),
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> NotificationPage:
    offset=0
    if cursor:
        try:
            data=decode_cursor(cursor)
        except ValueError as exc:
            raise HTTPException(status_code=422,detail="Invalid pagination cursor") from exc
        if data.get("kind")!="notifications" or not isinstance(data.get("offset"),int) or data["offset"]<0:
            raise HTTPException(status_code=422,detail="Invalid pagination cursor")
        offset=data["offset"]
    rows=connection.execute(
        "select id::text,kind,title,body,reference_type,reference_id::text,read_at,created_at from public.notifications where user_id=%s order by created_at desc,id desc limit %s offset %s",
        (user.id,limit+1,offset),
    ).fetchall()
    has_more=len(rows)>limit
    items=rows[:limit]
    next_cursor=encode_cursor({"offset":offset+limit,"kind":"notifications"}) if has_more else None
    return NotificationPage(items=items,next_cursor=next_cursor)


@router.patch("/notifications/{notification_id}/read", status_code=status.HTTP_204_NO_CONTENT)
def mark_notification_read(
    notification_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> None:
    row=connection.execute("update public.notifications set read_at=coalesce(read_at,now()) where id=%s and user_id=%s returning id",(notification_id,user.id)).fetchone()
    if row is None:
        raise HTTPException(status_code=404,detail="Notification not found")


@router.post("/notifications/read-all", status_code=status.HTTP_204_NO_CONTENT)
def mark_all_notifications_read(
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> None:
    connection.execute("update public.notifications set read_at=now() where user_id=%s and read_at is null",(user.id,))


@router.get("/me/notification-settings", response_model=list[SettingChange])
def get_notification_settings(
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> list[dict]:
    return connection.execute("select kind,in_app_enabled,push_enabled from public.notification_settings where user_id=%s order by kind",(user.id,)).fetchall()


@router.put("/me/notification-settings", response_model=list[SettingChange])
def update_notification_settings(
    update: SettingsUpdate,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> list[dict]:
    for setting in update.settings:
        connection.execute(
            "insert into public.notification_settings(user_id,kind,in_app_enabled,push_enabled) values (%s,%s,%s,%s) on conflict(user_id,kind) do update set in_app_enabled=excluded.in_app_enabled,push_enabled=excluded.push_enabled,updated_at=now()",
            (user.id,setting.kind,setting.in_app_enabled,setting.push_enabled),
        )
    return get_notification_settings(user,connection)


@router.get("/push/public-key")
def push_public_key() -> dict[str,str]:
    settings=get_settings()
    if not settings.vapid_public_key:
        raise HTTPException(status_code=503,detail="Web Push is not configured")
    return {"public_key":settings.vapid_public_key}


def _validate_push_endpoint(endpoint: str) -> None:
    parsed=urlsplit(endpoint)
    if parsed.scheme!="https" or not parsed.hostname or parsed.username or parsed.password:
        raise HTTPException(status_code=422,detail="Push endpoint must be a public HTTPS URL")
    host=parsed.hostname.rstrip(".").lower()
    if host in {"localhost","localhost.localdomain"} or host.endswith(".local") or host.endswith(".internal"):
        raise HTTPException(status_code=422,detail="Push endpoint host is not allowed")
    try:
        address=ipaddress.ip_address(host)
    except ValueError:
        address=None
    if address is not None and not address.is_global:
        raise HTTPException(status_code=422,detail="Push endpoint host is not allowed")
    allowed = (
        host == "fcm.googleapis.com"
        or host.endswith(".push.apple.com")
        or host.endswith(".push.services.mozilla.com")
        or host.endswith(".notify.windows.com")
    )
    if not allowed:
        raise HTTPException(status_code=422,detail="Push endpoint provider is not supported")


@router.post("/me/push-subscriptions", response_model=PushSubscriptionResponse, status_code=status.HTTP_201_CREATED)
def register_push_subscription(
    body: PushSubscriptionInput,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    settings=get_settings()
    if not settings.vapid_public_key or not settings.vapid_private_key:
        raise HTTPException(status_code=503,detail="Web Push is not configured")
    endpoint=str(body.endpoint)
    _validate_push_endpoint(endpoint)
    row=connection.execute(
        "insert into public.push_subscriptions(user_id,endpoint,p256dh,auth_secret) values (%s,%s,%s,%s) on conflict(endpoint) do update set user_id=excluded.user_id,p256dh=excluded.p256dh,auth_secret=excluded.auth_secret,updated_at=now() returning id::text,created_at",
        (user.id,endpoint,body.p256dh,body.auth),
    ).fetchone()
    return row


@router.delete("/me/push-subscriptions/{subscription_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_push_subscription(
    subscription_id: UUID,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> None:
    row=connection.execute("delete from public.push_subscriptions where id=%s and user_id=%s returning id",(subscription_id,user.id)).fetchone()
    if row is None:
        raise HTTPException(status_code=404,detail="Push subscription not found")
