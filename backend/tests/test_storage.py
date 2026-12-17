import unittest
from unittest.mock import patch

from fastapi import HTTPException

from app.core.storage import create_upload_url


class SignedUploadUrlTest(unittest.TestCase):
    @patch("app.core.storage.get_settings")
    @patch("app.core.storage._storage_request")
    def test_extracts_token_from_storage_url(self, storage_request, get_settings):
        get_settings.return_value.supabase_url = "https://example.supabase.co"
        storage_request.return_value = {
            "url": "/object/upload/sign/idea-images/user/shot.png?token=abc%2B123"
        }

        result = create_upload_url("idea-images", "user/shot.png", "image/png")

        self.assertEqual(result["token"], "abc+123")
        self.assertEqual(
            result["upload_url"],
            "https://example.supabase.co/storage/v1/object/upload/sign/idea-images/user/shot.png?token=abc%2B123",
        )

    @patch("app.core.storage.get_settings")
    @patch("app.core.storage._storage_request")
    def test_accepts_separate_token(self, storage_request, get_settings):
        get_settings.return_value.supabase_url = "https://example.supabase.co"
        storage_request.return_value = {"signedUrl": "https://example.supabase.co/upload", "token": "abc"}

        self.assertEqual(create_upload_url("idea-images", "shot.png", "image/png")["token"], "abc")

    @patch("app.core.storage._storage_request")
    def test_rejects_missing_token(self, storage_request):
        storage_request.return_value = {"url": "/object/upload/sign/idea-images/shot.png"}

        with self.assertRaises(HTTPException) as error:
            create_upload_url("idea-images", "shot.png", "image/png")
        self.assertEqual(error.exception.status_code, 503)


if __name__ == "__main__":
    unittest.main()
