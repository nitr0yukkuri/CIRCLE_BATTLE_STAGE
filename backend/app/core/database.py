from collections.abc import Generator

from fastapi import HTTPException, Request, status
from psycopg import Connection
from psycopg_pool import ConnectionPool

def create_database_pool(database_url: str) -> ConnectionPool:
    pool = ConnectionPool(
        conninfo=database_url,
        min_size=1,
        max_size=10,
        timeout=5,
        open=False,
        name="spark-api",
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
