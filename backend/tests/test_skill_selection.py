import unittest
from uuid import UUID

from fastapi.testclient import TestClient

from app.application import create_app
from app.core.auth import AuthenticatedUser, get_current_user
from app.core.config import Settings
from app.core.database import get_authenticated_db_connection


class FakeResult:
    def __init__(self, row=None, rows=None):
        self.row = row
        self.rows = rows or []

    def fetchone(self):
        return self.row

    def fetchall(self):
        return self.rows


class FakeSkillsConnection:
    def __init__(self):
        self.skills = {
            name: {"id": f"skill-{index}", "name": name, "slug": name}
            for index, name in enumerate(("フロントエンド", "バックエンド", "インフラ"), 1)
        }
        self.user_skills = {}
        self.skill_inserts = []

    def execute(self, query, params=None):
        statement = " ".join(query.lower().split())
        if statement.startswith("delete from public.user_skills"):
            self.user_skills.pop(params[0], None)
            return FakeResult()

        if statement.startswith("select id from public.skills where name=%s"):
            return FakeResult(self.skills.get(params[0]))

        if statement.startswith("insert into public.skills"):
            name, slug = params
            row = {"id": f"skill-{len(self.skills) + 1}", "name": name, "slug": slug}
            self.skills[name] = row
            self.skill_inserts.append(name)
            return FakeResult(row)

        if statement.startswith("insert into public.user_skills"):
            user_id, skill_id, level = params
            self.user_skills[user_id] = {skill_id: level}
            return FakeResult()

        if statement.startswith("select s.name,s.slug,us.level from public.user_skills"):
            user_id = params[0]
            rows = [
                {"name": skill["name"], "slug": skill["slug"], "level": level}
                for skill_id, level in self.user_skills.get(user_id, {}).items()
                for skill in self.skills.values()
                if skill["id"] == skill_id
            ]
            return FakeResult(rows=rows)

        raise AssertionError(f"Unexpected SQL: {query}")


class SkillSelectionTest(unittest.TestCase):
    def setUp(self):
        self.user_id = UUID("a3000000-0000-0000-0000-000000000001")
        self.user = AuthenticatedUser(
            id=self.user_id,
            email="a@ecc.ac.jp",
            claims={"sub": str(self.user_id), "role": "authenticated"},
        )
        self.connection = FakeSkillsConnection()
        self.app = create_app(
            Settings(_env_file=None, app_env="test", database_url=""),
            serverless=True,
        )
        self.app.dependency_overrides[get_current_user] = lambda: self.user
        self.app.dependency_overrides[get_authenticated_db_connection] = lambda: self.connection

    def tearDown(self):
        self.app.dependency_overrides.clear()

    def test_each_preseeded_profile_skill_can_be_selected_and_read_back(self):
        with TestClient(self.app) as client:
            for name in ("フロントエンド", "バックエンド", "インフラ"):
                response = client.put("/api/me/skills", json=[{"name": name, "level": 1}])

                self.assertEqual(response.status_code, 200, response.text)
                self.assertEqual(response.json(), [{"name": name, "slug": name, "level": 1}])

            saved = client.get("/api/me/skills")

        self.assertEqual(saved.status_code, 200, saved.text)
        self.assertEqual(saved.json(), [{"name": "インフラ", "slug": "インフラ", "level": 1}])
        self.assertEqual(self.connection.skill_inserts, [])

    def test_custom_skill_still_uses_existing_insert_fallback(self):
        with TestClient(self.app) as client:
            response = client.put("/api/me/skills", json=[{"name": "Rust", "level": 3}])

        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json(), [{"name": "Rust", "slug": "rust", "level": 3}])
        self.assertEqual(self.connection.skill_inserts, ["Rust"])


if __name__ == "__main__":
    unittest.main()
