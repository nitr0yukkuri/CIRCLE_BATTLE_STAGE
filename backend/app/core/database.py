from collections.abc import Generator
import json
from contextlib import contextmanager
from typing import Iterator

from fastapi import Depends, HTTPException, Request, status
from psycopg import Connection
from psycopg_pool import ConnectionPool
from psycopg.rows import dict_row

from app.core.auth import AuthenticatedUser, get_current_user, get_optional_current_user

API_ROLE_ANON = "spark_api_anon"
API_ROLE_AUTHENTICATED = "spark_api_authenticated"
SERVICE_ROLE = "service_role"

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
    try:
        with pool.connection() as connection:
            for role in (API_ROLE_ANON, API_ROLE_AUTHENTICATED, SERVICE_ROLE):
                connection.execute(f"SET LOCAL ROLE {role}")
                connection.execute("RESET ROLE")
    except Exception as exc:
        pool.close()
        raise RuntimeError(
            "DATABASE_URL must use a database role allowed to SET ROLE to "
            "spark_api_anon, spark_api_authenticated, and service_role"
        ) from exc
    return pool


def _set_request_role(connection: Connection, user: AuthenticatedUser | None) -> None:
    if user is None:
        connection.execute(
            "SELECT set_config('request.jwt.claim.sub', '', true)"
        )
        connection.execute(
            "SELECT set_config('request.jwt.claims', %s, true)",
            (json.dumps({"role": "anon"}),),
        )
        connection.execute("SELECT set_config('request.jwt.claim.role', 'anon', true)")
        connection.execute(f"SET LOCAL ROLE {API_ROLE_ANON}")
        return

    claims = user.claims | {"sub": str(user.id), "role": "authenticated"}
    connection.execute(
        "SELECT set_config('request.jwt.claim.sub', %s, true)",
        (str(user.id),),
    )
    connection.execute(
        "SELECT set_config('request.jwt.claims', %s, true)",
        (json.dumps(claims),),
    )
    connection.execute("SELECT set_config('request.jwt.claim.role', 'authenticated', true)")
    connection.execute(f"SET LOCAL ROLE {API_ROLE_AUTHENTICATED}")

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
    _set_request_role(connection, None)
    yield connection


def get_authenticated_db_connection(
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_db_connection),
) -> Generator[Connection, None, None]:
    _set_request_role(connection, user)
    yield connection


def get_optional_db_connection(
    user: AuthenticatedUser | None = Depends(get_optional_current_user),
    connection: Connection = Depends(get_db_connection),
) -> Generator[Connection, None, None]:
    _set_request_role(connection, user)
    yield connection


@contextmanager
def user_scoped_connection(pool: ConnectionPool, user: AuthenticatedUser) -> Iterator[Connection]:
    """Open a short transaction using this verified caller's RLS role."""
    with pool.connection() as connection:
        _set_request_role(connection, user)
        yield connection


@contextmanager
def run_as_service_role(connection: Connection) -> Iterator[Connection]:
    """Temporarily elevate only trusted, server-owned writes within a request."""
    previous_role = connection.execute("SELECT current_user AS role").fetchone()["role"]
    if previous_role not in (API_ROLE_ANON, API_ROLE_AUTHENTICATED):
        raise RuntimeError(f"Cannot elevate from unexpected database role: {previous_role}")
    connection.execute(f"SET LOCAL ROLE {SERVICE_ROLE}")
    try:
        yield connection
    except Exception:
        # The outer request transaction will roll back and reset the role.
        raise
    else:
        connection.execute(f"SET LOCAL ROLE {previous_role}")
