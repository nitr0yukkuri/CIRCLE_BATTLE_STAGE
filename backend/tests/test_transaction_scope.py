import unittest
from contextlib import contextmanager
from unittest.mock import MagicMock, patch
from uuid import UUID

from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.database import get_authenticated_db_connection


class TransactionScopeTests(unittest.TestCase):
    def test_commit_precedes_response_headers(self):
        events = []
        connection = MagicMock()
        user = AuthenticatedUser(
            id=UUID("1cf09fe8-6ae3-4336-8351-75abc06d8a11"),
            email="test@ecc.ac.jp",
            claims={},
        )

        class Source:
            @contextmanager
            def connection(self):
                yield connection
                events.append("commit")

        app = FastAPI()
        app.dependency_overrides[get_current_user] = lambda: user

        @app.post("/")
        def write(db=Depends(get_authenticated_db_connection, scope="function")):
            events.append("write")
            return {"ok": True}

        async def observe_response(scope, receive, send):
            async def observed_send(message):
                if message["type"] == "http.response.start":
                    events.append("response")
                await send(message)

            await app(scope, receive, observed_send)

        with patch("app.core.database.get_connection_source", return_value=Source()):
            with TestClient(observe_response) as client:
                self.assertEqual(client.post("/").status_code, 200)
        self.assertEqual(events, ["write", "commit", "response"])
