import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import app


class VercelStartupTest(unittest.TestCase):
    def test_health_with_production_entrypoint(self):
        settings = Settings(_env_file=None, app_env="test", database_url="")
        with patch("app.application.get_settings", return_value=settings):
            with TestClient(app) as client:
                response = client.get("/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "ok")


if __name__ == "__main__":
    unittest.main()
