from uuid import uuid4

from psycopg import Connection

from app.core.database import run_as_service_role


def enqueue_notification(
    connection: Connection,
    *,
    user_id: str,
    kind: str,
    title: str,
    body: str,
    reference_type: str | None = None,
    reference_id: str | None = None,
) -> None:
    """Write an idempotently unique outbox event in the caller's transaction."""
    event_key = f"{kind}:{user_id}:{reference_type or 'none'}:{reference_id or 'none'}:{uuid4()}"
    with run_as_service_role(connection):
        connection.execute(
            """
            insert into public.notification_outbox(event_key,user_id,kind,payload)
            values (
                %s,%s,%s,
                jsonb_build_object(
                    'title',%s::text,
                    'body',%s::text,
                    'reference_type',%s::text,
                    'reference_id',%s::text
                )
            )
            """,
            (event_key,user_id,kind,title,body,reference_type,reference_id),
        )
