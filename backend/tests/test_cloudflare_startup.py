import unittest

from fastapi.testclient import TestClient

from app.application import create_app
from app.core.config import Settings


class CloudflareStartupTest(unittest.TestCase):
    def test_serverless_health_without_psycopg(self):
        settings = Settings(_env_file=None, app_env="test", database_url="")
        with TestClient(create_app(settings, serverless=True)) as client:
            response = client.get("/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["status"], "ok")


if __name__ == "__main__":
    unittest.main()
