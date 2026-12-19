import unittest
import asyncio
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from app.core.db_types import DatabaseError
from app.core.hyperdrive import HyperdriveConnections
from app.core.errors import database_exception_handler


class PgError(Exception):
    pass


class HyperdriveTransactionTests(unittest.TestCase):
    def setUp(self):
        self.binding = SimpleNamespace(
            host="local.db", port=5432, database="test", user="worker", password="fixture",
        )
        self.connection = MagicMock()
        self.cursor = self.connection.cursor.return_value
        self.cursor.description = [("role",)]
        self.cursor.fetchall.return_value = [("spark_api_authenticated",)]
        self.cursor.rowcount = 1
        dbapi = SimpleNamespace(connect=MagicMock(return_value=self.connection), Error=PgError)
        self.driver = patch.dict("sys.modules", {"pg8000": SimpleNamespace(dbapi=dbapi)})
        self.driver.start()
        self.addCleanup(self.driver.stop)

    def test_commit_and_release_the_connection(self):
        with HyperdriveConnections(self.binding).connection() as connection:
            result = connection.execute("select current_user as role")
            self.assertEqual(result.rowcount, 1)
            self.assertEqual(result.fetchone(), {"role": "spark_api_authenticated"})
        self.cursor.close.assert_called_once()
        self.cursor.execute.assert_called_once_with("select current_user as role", ())
        self.connection.commit.assert_called_once()
        self.connection.close.assert_called_once()

    def test_sql_error_rolls_back_and_retains_only_the_state(self):
        self.cursor.execute.side_effect = PgError({"C": "23505", "M": "sensitive detail"})
        with self.assertRaises(DatabaseError) as caught:
            with HyperdriveConnections(self.binding).connection() as connection:
                connection.execute("select 1")
        self.assertEqual(caught.exception.sqlstate, "23505")
        self.assertNotIn("sensitive detail", str(caught.exception))
        self.connection.commit.assert_not_called()
        self.connection.rollback.assert_called_once()
        self.connection.close.assert_called_once()

    def test_account_quota_is_reported_without_exposing_database_details(self):
        self.cursor.execute.side_effect = PgError({
            "C": "58000", "M": "Usage limit for account exceeded. Usage resets at 00:00 UTC.",
        })
        with self.assertRaises(DatabaseError) as caught:
            with HyperdriveConnections(self.binding).connection() as connection:
                connection.execute("select 1")
        self.assertTrue(caught.exception.usage_limit_exceeded)
        request = SimpleNamespace(state=SimpleNamespace(request_id="test"))
        response = asyncio.run(database_exception_handler(request, caught.exception))
        self.assertEqual(response.status_code, 503)
        self.assertIn(b"database_quota_exceeded", response.body)
        self.assertNotIn(b"Usage resets", response.body)

    def test_other_system_errors_are_not_misclassified_as_quota(self):
        self.cursor.execute.side_effect = PgError({"C": "58000", "M": "Internal error."})
        with self.assertRaises(DatabaseError) as caught:
            with HyperdriveConnections(self.binding).connection() as connection:
                connection.execute("select 1")
        self.assertFalse(caught.exception.usage_limit_exceeded)
