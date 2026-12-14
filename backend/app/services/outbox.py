import asyncio
import json
import logging
from typing import Any

from fastapi import FastAPI

from app.core.config import get_settings

logger = logging.getLogger("spark.notifications")


def _notification_url(reference_type: str | None, reference_id: str | None) -> str:
    if not reference_type or not reference_id:
        return "/notifications"
    if reference_type == "idea":
        return f"/ideas/{reference_id}"
    if reference_type == "team":
        return f"/teams/{reference_id}"
    return "/notifications"


def _webpush(subscription: dict[str, Any], payload: dict[str, Any], settings) -> None:
    from pywebpush import webpush

    webpush(
        subscription_info={
            "endpoint": subscription["endpoint"],
            "keys": {"p256dh": subscription["p256dh"], "auth": subscription["auth_secret"]},
        },
        data=json.dumps(payload, ensure_ascii=False),
        vapid_private_key=settings.vapid_private_key,
        vapid_claims={"sub": settings.vapid_subject},
        timeout=5,
    )


def process_outbox_batch(app: FastAPI, batch_size: int = 20) -> int:
    settings = get_settings()
    pool = getattr(app.state, "database_pool", None)
    if pool is None:
        return 0
    with pool.connection() as connection:
        events = connection.execute(
            """
            with due as (
              select id from public.notification_outbox
              where processed_at is null and next_attempt_at <= now()
                and (locked_until is null or locked_until < now()) and attempts < 20
              order by created_at for update skip locked limit %s
            )
            update public.notification_outbox o
            set attempts=o.attempts+1,locked_until=now()+interval '2 minutes'
            from due where o.id=due.id returning o.id,o.user_id,o.kind,o.payload,o.attempts
            """,
            (batch_size,),
        ).fetchall()
    for event in events:
        try:
            payload = event["payload"]
            with pool.connection() as connection:
                preference = connection.execute(
                    "select in_app_enabled,push_enabled from public.notification_settings where user_id=%s and kind=%s",
                    (event["user_id"],event["kind"]),
                ).fetchone()
                in_app_enabled = preference["in_app_enabled"] if preference else True
                push_enabled = preference["push_enabled"] if preference else False
                if in_app_enabled:
                    connection.execute(
                        """
                        insert into public.notifications(outbox_id,user_id,kind,title,body,reference_type,reference_id)
                        values (%s,%s,%s,%s,%s,%s,%s)
                        on conflict (outbox_id) where outbox_id is not null do nothing
                        """,
                        (event["id"],event["user_id"],event["kind"],payload.get("title","Sparkからのお知らせ"),
                         payload.get("body",""),payload.get("reference_type"),payload.get("reference_id")),
                    )
                subscriptions = []
                if push_enabled and settings.vapid_public_key and settings.vapid_private_key:
                    subscriptions = connection.execute(
                        "select id,endpoint,p256dh,auth_secret from public.push_subscriptions where user_id=%s",
                        (event["user_id"],),
                    ).fetchall()
            push_payload = {
                "title": payload.get("title","Sparkからのお知らせ"),
                "body": payload.get("body",""),
                "url": _notification_url(payload.get("reference_type"),payload.get("reference_id")),
            }
            for subscription in subscriptions:
                try:
                    _webpush(subscription,push_payload,settings)
                except Exception as exc:
                    status_code = getattr(exc,"response",None)
                    status_code = getattr(status_code,"status_code",None)
                    if status_code in (404,410):
                        with pool.connection() as connection:
                            connection.execute("delete from public.push_subscriptions where id=%s",(subscription["id"],))
                        continue
                    raise
            with pool.connection() as connection:
                connection.execute("update public.notification_outbox set processed_at=now(),locked_until=null,last_error=null where id=%s",(event["id"],))
        except Exception as exc:
            delay = min(3600, 2 ** min(int(event["attempts"]), 10))
            with pool.connection() as connection:
                connection.execute(
                    "update public.notification_outbox set next_attempt_at=now()+(%s * interval '1 second'),locked_until=null,last_error=%s where id=%s",
                    (delay,type(exc).__name__[:80],event["id"]),
                )
            logger.warning("notification outbox delivery deferred event_id=%s error_type=%s",event["id"],type(exc).__name__)
    return len(events)


async def run_outbox_worker(app: FastAPI) -> None:
    settings = get_settings()
    while True:
        try:
            await asyncio.to_thread(process_outbox_batch,app)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("notification outbox worker failed error_type=%s",type(exc).__name__)
        await asyncio.sleep(max(1,settings.notification_worker_interval_seconds))
