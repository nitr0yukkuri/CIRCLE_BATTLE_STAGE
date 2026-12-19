from contextlib import contextmanager
from typing import Iterator

from app.core.db_types import Connection, DatabaseError


class _Rows:
    def __init__(self, rows, rowcount):
        self.rows = iter(rows)
        self.rowcount = rowcount

    def fetchone(self):
        return next(self.rows, None)

    def fetchall(self):
        return list(self.rows)


class _Connection:
    def __init__(self, connection):
        self.connection = connection

    def execute(self, sql, params=None):
        cursor = self.connection.cursor()
        try:
            cursor.execute(sql, params if params is not None else ())
            rows = ()
            if cursor.description is not None:
                columns = [field[0] for field in cursor.description]
                rows = [dict(zip(columns, row)) for row in cursor.fetchall()]
            return _Rows(rows, cursor.rowcount)
        finally:
            cursor.close()


class HyperdriveConnections:
    def __init__(self, binding):
        self.binding = binding

    @contextmanager
    def connection(self) -> Iterator[Connection]:
        from pg8000 import dbapi

        binding = self.binding
        connection = None
        try:
            # Hyperdrive pools the origin connection. Each client owns its
            # transaction; SET LOCAL ROLE and JWT claims end with that transaction.
            connection = dbapi.connect(
                host=str(binding.host),
                port=int(binding.port),
                database=str(binding.database),
                user=str(binding.user),
                password=str(binding.password),
                ssl_context=False,
                tcp_keepalive=False,
                timeout=10,
            )
            yield _Connection(connection)
            connection.commit()
        except BaseException as exc:
            if connection is not None:
                try:
                    connection.rollback()
                except dbapi.Error:
                    pass
            if isinstance(exc, dbapi.Error):
                details = exc.args[0] if exc.args else None
                state = details.get("C") if isinstance(details, dict) else None
                message = details.get("M", "") if isinstance(details, dict) else ""
                # Hyperdrive reports its daily account quota via SQLSTATE 58000.
                # Never expose the original database message to clients.
                quota = state == "58000" and isinstance(message, str) and "usage limit for account exceeded" in message.lower()
                raise DatabaseError(state, usage_limit_exceeded=quota) from exc
            raise
        finally:
            if connection is not None:
                connection.close()
