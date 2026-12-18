import unittest
from unittest.mock import MagicMock
from uuid import UUID

from app.api.routes.chat import _sync_message_decision
from app.services.decision_detection import detect_decision


class DecisionDetectionTests(unittest.TestCase):
    def test_explicit_decisions_are_recorded(self):
        for message in (
            "フロントは React に決定しました。", "データベースを Supabase に決定した",
            "担当を決定しました。", "決定：認証は Microsoft を使う",
            "決定事項：API は FastAPI を使う", "画面構成は決定です。",
            "DBはメディアパイプに決定します", "APIは確定します。",
        ):
            with self.subTest(message=message):
                result = detect_decision(message)
                self.assertIsNotNone(result)
                self.assertEqual(result[1], message)
                self.assertTrue(1 <= len(result[0]) <= 160)

    def test_questions_negation_and_proposals_are_not_recorded(self):
        for message in (
            "React に決定しましたか？", "React に決定ですか。", "React に決定したかな",
            "まだ決定していません", "React に決定しない", "React に決定したら教えて",
            "React に決定する予定", "React に決定したい", "仮決定：React",
            "未決定：React", "決定候補：React", "React に決定するか検討中",
            "決定：Reactを使うか", "決定：Reactは検討中", "決定：Reactを使う予定",
            "決定：Reactかもしれない", "もしReactに決定した", "例えばReactに決定しました",
            "決定という言葉の意味", "React はどうですか？", "追加したい", "",
        ):
            with self.subTest(message=message):
                self.assertIsNone(detect_decision(message))

    def test_title_is_bounded_and_original_is_kept(self):
        message = "決定：" + "あ" * 300
        title, body = detect_decision(message)
        self.assertEqual(len(title), 160)
        self.assertEqual(body, message)

    def test_deleting_or_editing_a_message_does_not_remove_a_decision(self):
        connection = MagicMock()
        team, message, author = UUID(int=1), UUID(int=2), UUID(int=3)
        _sync_message_decision(connection, team, message, author, None)
        _sync_message_decision(connection, team, message, author, "考え直しました")
        connection.execute.assert_not_called()
