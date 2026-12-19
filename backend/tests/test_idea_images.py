import unittest
from types import SimpleNamespace
from unittest.mock import MagicMock, patch
from uuid import UUID

from fastapi import HTTPException

from app.api.routes import images, ideas

USER_ID = UUID('b3000000-0000-0000-0000-000000000001')
IDEA_ID = UUID('b4000000-0000-0000-0000-000000000001')
USER = SimpleNamespace(id=USER_ID)


class IdeaImageTest(unittest.TestCase):
    def test_upload_path_is_issued_to_owner_without_creating_metadata(self):
        connection = MagicMock()
        connection.execute.return_value.fetchone.return_value = {"author_id": USER_ID, "deleted_at": None}
        body = images.ImageUploadUrlRequest(content_type="image/png")
        result = images.create_idea_image_upload_path(IDEA_ID, body, USER, connection)
        self.assertTrue(result["storage_path"].startswith(f"{USER_ID}/{IDEA_ID}/"))
        self.assertTrue(result["storage_path"].endswith(".png"))
        self.assertEqual(result["max_bytes"], 10 * 1024 * 1024)
        self.assertEqual(connection.execute.call_count, 1)

    def test_upload_path_rejects_other_users_and_deleted_ideas(self):
        for row, expected in [({"author_id": UUID(int=1), "deleted_at": None}, 403),
                              ({"author_id": USER_ID, "deleted_at": "deleted"}, 404), (None, 404)]:
            connection = MagicMock()
            connection.execute.return_value.fetchone.return_value = row
            with self.assertRaises(HTTPException) as error:
                images.create_idea_image_upload_path(
                    IDEA_ID, images.ImageUploadUrlRequest(content_type="image/jpeg"), USER, connection,
                )
            self.assertEqual(error.exception.status_code, expected)

    def test_image_path_checks_idea_access_before_returning_storage_path(self):
        connection = MagicMock()
        connection.execute.return_value.fetchone.return_value = {"storage_path": "private/path.png"}
        with patch.object(images, "get_idea_by_id", side_effect=HTTPException(404)):
            with self.assertRaises(HTTPException):
                images.get_idea_image_path(IDEA_ID, 0, None, connection)
        connection.execute.assert_not_called()
        with patch.object(images, "get_idea_by_id") as check:
            self.assertEqual(images.get_idea_image_path(IDEA_ID, 0, USER, connection)["storage_path"], "private/path.png")
            check.assert_called_once_with(str(IDEA_ID), USER, connection)

    def test_missing_upload_is_rejected_before_existing_images_are_changed(self):
        connection = MagicMock()
        connection.execute.return_value.fetchall.return_value = []
        connection.execute.return_value.fetchone.return_value = {"uploaded": False}
        with self.assertRaises(HTTPException) as error:
            ideas._set_images(connection, USER_ID, str(IDEA_ID), [f"{USER_ID}/{IDEA_ID}/missing.png"])
        self.assertEqual(error.exception.status_code, 422)
        self.assertFalse(any("delete from" in call.args[0] for call in connection.execute.call_args_list))

    def test_existing_images_can_be_kept_without_reupload(self):
        path = f"{USER_ID}/{IDEA_ID}/old.png"
        connection = MagicMock()
        connection.execute.return_value.fetchall.return_value = [{"storage_path": path}]
        ideas._set_images(connection, USER_ID, str(IDEA_ID), [path])
        queries = [call.args[0] for call in connection.execute.call_args_list]
        self.assertFalse(any("is_uploaded_idea_image" in query for query in queries))
        self.assertTrue(any("insert into public.idea_images" in query for query in queries))


if __name__ == "__main__":
    unittest.main()
