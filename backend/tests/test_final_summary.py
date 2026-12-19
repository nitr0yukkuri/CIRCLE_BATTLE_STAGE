import unittest
from contextlib import nullcontext
from unittest.mock import MagicMock, patch
from uuid import UUID

import httpx
from fastapi import HTTPException

from app.api.routes import ai, teams
from app.core.auth import AuthenticatedUser
from app.core.config import Settings
from app.services.ai_provider import request_completion


TEAM = UUID("a5000000-0000-0000-0000-000000000001")
USER = AuthenticatedUser(id=UUID("a3000000-0000-0000-0000-000000000001"), email="a@ecc.ac.jp", claims={})


class FinalSummaryTest(unittest.TestCase):
    def setUp(self):
        self.settings = Settings(_env_file=None, gemini_api_key="test-gemini", groq_api_key="test-groq")

    def test_provider_order_and_deduplication(self):
        settings = self.settings.model_copy(update={"ai_provider_order": "gemini,groq,gemini,openai"})
        self.assertEqual([p[0] for p in ai._provider_chain(settings)], ["gemini", "groq"])
        settings = settings.model_copy(update={"gemini_api_key": ""})
        self.assertEqual([p[0] for p in ai._provider_chain(settings)], ["groq"])

    def test_groq_request_uses_groq_endpoint_and_model(self):
        response = MagicMock()
        response.json.return_value = {"choices": [{"message": {"content": '{"text":"ok"}'}}]}
        with patch("app.services.ai_provider.request_http", return_value=response) as request:
            self.assertEqual(request_completion("groq", "openai/gpt-oss-20b", "test", "system", "prompt", self.settings),
                             ('{"text":"ok"}', None))
        args, kwargs = request.call_args
        self.assertEqual(args[1], "https://api.groq.com/openai/v1/chat/completions")
        self.assertEqual(kwargs["json"]["model"], "openai/gpt-oss-20b")
        self.assertEqual(kwargs["json"]["reasoning_effort"], "low")
        self.assertEqual(kwargs["headers"]["Authorization"], "Bearer test")

    def test_gemini_uses_minimal_thinking(self):
        response = MagicMock()
        response.json.return_value = {"candidates": [{"content": {"parts": [{"text": '{"text":"ok"}'}]}}]}
        with patch("app.services.ai_provider.request_http", return_value=response) as request:
            self.assertEqual(request_completion("gemini", self.settings.gemini_model, "test", "system", "prompt", self.settings),
                             ('{"text":"ok"}', None))
        self.assertIn("/models/gemini-3.5-flash-lite:", request.call_args.args[1])
        self.assertEqual(request.call_args.kwargs["json"]["generationConfig"]["thinkingConfig"],
                         {"thinkingLevel": "minimal"})

    def test_falls_back_on_rate_limit(self):
        response = httpx.Response(429, request=httpx.Request("POST", "https://example.invalid"))
        failure = httpx.HTTPStatusError("rate limited", request=response.request, response=response)
        with patch.object(ai, "get_settings", return_value=self.settings), \
             patch.object(ai, "user_scoped_connection", return_value=nullcontext(MagicMock())), \
             patch.object(ai, "run_as_service_role", side_effect=lambda conn: nullcontext(conn)), \
             patch.object(ai, "_team_context", return_value="{}"), \
             patch.object(ai, "_require_summary_author"), \
             patch.object(ai, "_circuit_open", return_value=False), \
             patch.object(ai, "_record_result") as record, \
             patch.object(ai, "request_completion", side_effect=[failure, ('{"text":"決定事項"}', None)]) as complete:
            self.assertEqual(ai._generate_summary(object(), USER, TEAM), ("決定事項", "groq"))
        self.assertEqual([call.args[0] for call in complete.call_args_list], ["gemini", "groq"])
        self.assertEqual([call.args[-1] for call in record.call_args_list], [False, True])

    def test_no_call_without_author(self):
        with patch.object(ai, "get_settings", return_value=self.settings), \
             patch.object(ai, "user_scoped_connection", return_value=nullcontext(MagicMock())), \
             patch.object(ai, "_team_context", side_effect=HTTPException(403)), \
             patch.object(ai, "request_completion") as complete:
            with self.assertRaises(HTTPException):
                ai._generate_summary(object(), USER, TEAM)
            complete.assert_not_called()

    def test_summary_author_check_rejects_other_members(self):
        connection = MagicMock()
        connection.execute.return_value.fetchone.return_value = {"allowed": False}
        with patch.object(ai, "_require_team_member"):
            with self.assertRaises(HTTPException) as error:
                ai._require_summary_author(connection, TEAM, USER.id)
        self.assertEqual(error.exception.status_code, 403)
        connection.execute.return_value.fetchone.return_value = {"allowed": True}
        with patch.object(ai, "_require_team_member"):
            ai._require_summary_author(connection, TEAM, USER.id)

    def test_saved_summary_can_be_regenerated(self):
        connection = MagicMock()
        saved = {"status": "ready", "text": "更新済み", "provider": "gemini", "completed_at": None}
        connection.execute.return_value.fetchone.side_effect = [{"generation_id": UUID(int=1)}, saved]
        with patch.object(ai, "get_connection_source", return_value=object()), \
             patch.object(ai, "user_scoped_connection", return_value=nullcontext(connection)), \
             patch.object(ai, "_require_summary_author"), \
             patch.object(ai, "_generate_summary", return_value=("更新済み", "gemini")) as generate:
            self.assertEqual(ai.create_final_summary(TEAM, object(), USER), saved)
            generate.assert_called_once()
        claim_sql = connection.execute.call_args_list[0].args[0]
        self.assertIn("status in ('ready','failed')", claim_sql)
        self.assertNotIn("text=null", claim_sql)

    def test_failed_regeneration_preserves_previous_summary(self):
        connection = MagicMock()
        connection.execute.return_value.fetchone.return_value = {"generation_id": UUID(int=1)}
        with patch.object(ai, "get_connection_source", return_value=object()), \
             patch.object(ai, "user_scoped_connection", return_value=nullcontext(connection)), \
             patch.object(ai, "_require_summary_author"), \
             patch.object(ai, "_generate_summary", side_effect=HTTPException(503)):
            with self.assertRaises(HTTPException):
                ai.create_final_summary(TEAM, object(), USER)
        recovery_sql = connection.execute.call_args_list[1].args[0]
        self.assertIn("when text is not null then 'ready'", recovery_sql)
        self.assertIn("generation_id=%s", recovery_sql)

    def test_concurrent_generation_is_rejected(self):
        connection = MagicMock()
        connection.execute.return_value.fetchone.return_value = None
        with patch.object(ai, "get_connection_source", return_value=object()), \
             patch.object(ai, "user_scoped_connection", return_value=nullcontext(connection)), \
             patch.object(ai, "_require_summary_author"), \
             patch.object(ai, "_saved_summary", return_value={"status": "pending"}), \
             patch.object(ai, "_generate_summary") as generate:
            with self.assertRaises(HTTPException) as error:
                ai.create_final_summary(TEAM, object(), USER)
            self.assertEqual(error.exception.status_code, 409)
            generate.assert_not_called()

    def test_leader_cannot_leave_even_when_selecting_successor(self):
        connection = MagicMock()
        connection.execute.return_value.fetchone.return_value = {"allowed": True}
        with patch.object(teams, "_lock_membership_change"), \
             patch.object(teams, "_require_team_member", return_value={"leader_id": USER.id}):
            with self.assertRaises(HTTPException) as error:
                teams.leave_team(TEAM, teams.LeaveTeamRequest(new_leader_public_id=UUID(int=2)), USER, connection)
            self.assertEqual(error.exception.status_code, 409)
        self.assertIn("can_delete_team", connection.execute.call_args.args[0])

    def test_creator_cannot_leave_after_leadership_transfer(self):
        connection = MagicMock()
        connection.execute.return_value.fetchone.return_value = {"allowed": True}
        with patch.object(teams, "_lock_membership_change"), \
             patch.object(teams, "_require_team_member", return_value={"leader_id": UUID(int=1)}):
            with self.assertRaises(HTTPException) as error:
                teams.leave_team(TEAM, None, USER, connection)
            self.assertEqual(error.exception.status_code, 409)

    def test_only_owner_or_leader_can_delete_team(self):
        connection = MagicMock()
        for result, expected in [("forbidden", 403), ("not_found", 404)]:
            connection.execute.return_value.fetchone.return_value = {"result": result}
            with self.assertRaises(HTTPException) as error:
                teams.delete_team(TEAM, USER, connection)
            self.assertEqual(error.exception.status_code, expected)
        connection.execute.return_value.fetchone.return_value = {"result": "deleted"}
        teams.delete_team(TEAM, USER, connection)

    def test_member_leaves_only_as_self(self):
        connection = MagicMock()
        connection.execute.return_value.fetchone.return_value = {"allowed": False}
        with patch.object(teams, "_lock_membership_change"), \
             patch.object(teams, "_require_team_member", return_value={"leader_id": UUID(int=1)}):
            teams.leave_team(TEAM, None, USER, connection)
        sql, params = connection.execute.call_args.args
        self.assertIn("left_at=now()", sql)
        self.assertEqual(params, (TEAM, USER.id))


if __name__ == "__main__":
    unittest.main()
