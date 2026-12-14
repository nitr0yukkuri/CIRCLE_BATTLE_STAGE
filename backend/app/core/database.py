from collections.abc import Generator
import json

from fastapi import Depends, HTTPException, Request, status
from psycopg import Connection
from psycopg_pool import ConnectionPool
from psycopg.rows import dict_row

from app.core.auth import AuthenticatedUser, get_current_user

def create_database_pool(database_url: str) -> ConnectionPool:
    pool = ConnectionPool(
        conninfo=database_url,
        min_size=1,
        max_size=10,
        timeout=5,
        open=False,
        name="spark-api",
        kwargs={"row_factory": dict_row},
    )
    pool.open(wait=True, timeout=5)
    return pool

def get_db_connection(request: Request) -> Generator[Connection, None, None]:
    pool: ConnectionPool | None = getattr(request.app.state, "database_pool", None)
    if pool is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database is not configured",
        )

    with pool.connection() as connection:
        yield connection


def get_anonymous_db_connection(
    connection: Connection = Depends(get_db_connection),
) -> Generator[Connection, None, None]:
    # The API connects with a server-side database credential that bypasses RLS.
    # Route queries must therefore scope every private read/write explicitly.
    connection.execute("SELECT set_config('request.jwt.claim.role', 'anon', true)")
    yield connection


def get_authenticated_db_connection(
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_db_connection),
) -> Generator[Connection, None, None]:
    # Keep the caller identity available to SQL helpers. The DB credential is
    # privileged, so the route remains responsible for explicit authorization.
    connection.execute("SELECT set_config('request.jwt.claim.sub', %s, true)", (str(user.id),))
    connection.execute(
        "SELECT set_config('request.jwt.claims', %s, true)",
        (json.dumps(user.claims | {"sub": str(user.id), "role": "authenticated"}),),
    )
    connection.execute("SELECT set_config('request.jwt.claim.role', 'authenticated', true)")
    yield connection
