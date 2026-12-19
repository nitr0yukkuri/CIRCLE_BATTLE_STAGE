import json
import unittest
from uuid import UUID

from app.core.auth import AuthenticatedUser
from app.core.database import (
    get_anonymous_db_connection,
    get_authenticated_db_connection,
    get_optional_db_connection,
    run_as_service_role,
)


class RecordingConnection:
    def __init__(self, current_role="spark_api_authenticated"):
        self.calls: list[tuple[str, tuple | None]] = []
        self.current_role = current_role

    def execute(self, query: str, params: tuple | None = None):
        self.calls.append((query, params))
        if query == "SELECT current_user AS role":
            return RecordingResult(self.current_role)
        if query.startswith("SET LOCAL ROLE "):
            self.current_role = query.removeprefix("SET LOCAL ROLE ")
        return None


class RecordingResult:
    def __init__(self, role: str):
        self.role = role

    def fetchone(self):
        return {"role": self.role}


class RequestRlsRoleTests(unittest.TestCase):
    def setUp(self):
        self.connection = RecordingConnection()
        self.user = AuthenticatedUser(
            id=UUID("a3000000-0000-0000-0000-000000000001"),
            email="a@ecc.ac.jp",
            claims={"sub": "a3000000-0000-0000-0000-000000000001", "role": "authenticated", "email": "a@ecc.ac.jp"},
        )

    def _advance_dependency(self, generator):
        self.assertIs(next(generator), self.connection)
        generator.close()

    def test_authenticated_request_sets_claims_before_non_bypass_role(self):
        self._advance_dependency(get_authenticated_db_connection(self.user, self.connection))
        sql = [query for query, _ in self.connection.calls]
        self.assertIn("set_config('request.jwt.claim.sub', %s, true)", sql[0])
        self.assertIn("set_config('request.jwt.claims', %s, true)", sql[0])
        self.assertIn("set_config('request.jwt.claim.role', %s, true)", sql[0])
        subject, claims, role = self.connection.calls[0][1]
        self.assertEqual((subject, role), (str(self.user.id), "authenticated"))
        self.assertEqual(json.loads(claims)["sub"], str(self.user.id))
        self.assertIn("SET LOCAL ROLE spark_api_authenticated", sql)
        self.assertLess(0, sql.index("SET LOCAL ROLE spark_api_authenticated"))

    def test_optional_anonymous_request_uses_anon_role(self):
        self._advance_dependency(get_optional_db_connection(None, self.connection))
        subject, claims, role = self.connection.calls[0][1]
        self.assertEqual((subject, json.loads(claims), role), ("", {"role": "anon"}, "anon"))
        self.assertEqual(self.connection.calls[-1][0], "SET LOCAL ROLE spark_api_anon")

    def test_public_dependency_uses_anon_role(self):
        self._advance_dependency(get_anonymous_db_connection(self.connection))
        self.assertEqual(self.connection.calls[-1][0], "SET LOCAL ROLE spark_api_anon")

    def test_service_elevation_is_narrow_and_returns_to_user_role(self):
        with run_as_service_role(self.connection):
            self.connection.execute("INSERT INTO public.notification_outbox ...")
        roles = [query for query, _ in self.connection.calls if query.startswith("SET LOCAL ROLE")]
        self.assertEqual(roles, ["SET LOCAL ROLE service_role", "SET LOCAL ROLE spark_api_authenticated"])

    def test_service_elevation_restores_anonymous_role(self):
        connection = RecordingConnection("spark_api_anon")
        with run_as_service_role(connection):
            connection.execute("INSERT INTO public.test_table ...")
        roles = [query for query, _ in connection.calls if query.startswith("SET LOCAL ROLE")]
        self.assertEqual(roles, ["SET LOCAL ROLE service_role", "SET LOCAL ROLE spark_api_anon"])


if __name__ == "__main__":
    unittest.main()
