from uuid import UUID

from app.core.db_types import Connection

from app.core.database import run_as_service_role


def reserve_daily_request(connection: Connection, user_id: UUID, daily_limit: int) -> bool:
    """Atomically reserve one external AI call for the current user and day."""
    with run_as_service_role(connection):
        row = connection.execute(
            """
            insert into public.ai_usage_daily(user_id,usage_date,request_count)
            values (%s,current_date,1)
            on conflict(user_id,usage_date) do update
              set request_count=public.ai_usage_daily.request_count+1
              where public.ai_usage_daily.request_count < %s
            returning request_count
            """,
            (user_id,daily_limit),
        ).fetchone()
    return row is not None
