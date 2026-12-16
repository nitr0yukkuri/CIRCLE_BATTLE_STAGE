import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

from fastapi import HTTPException

from app.api.routes import ideas
from app.core.pagination import encode_cursor

NOW = datetime(2026, 12, 16, tzinfo=timezone.utc)


def idea_row(index: int) -> dict:
    return {
        "id": f"00000000-0000-0000-0000-{index:012d}",
        "title": f"idea {index}",
        "description": "description",
        "background": None,
        "tags": [f"tag{index % 7}", "common"],
        "likes": index % 13,
        "proposals": index % 5,
        "status": "recruiting",
        "created_at": NOW - timedelta(hours=index),
        "published_at": NOW - timedelta(hours=index),
        "updated_at": NOW,
        "image_positions": [],
        "max_members": 4,
        "author_public_id": "author",
        "author_name": "author",
        "author_skills": [],
        "is_liked": False,
        "is_bookmarked": False,
    }


class IdeaFeedTests(unittest.TestCase):
    def feed(self, rows: list[dict], *, sort: str, cursor: str | None = None, limit: int = 20):
        # Every argument is passed explicitly because FastAPI's Query()/Depends()
        # defaults are only resolved by the framework.
        with (
            patch.object(ideas, "_select_public_ideas", lambda *_args, **_kwargs: [dict(row) for row in rows]),
            patch.object(ideas, "_tag_interests", lambda *_args: {}),
            patch.object(ideas, "_personal_similarity_scores", lambda *_args: {}),
        ):
            return ideas.get_idea_feed(cursor=cursor, limit=limit, sort=sort, user=None, connection=None)

    def all_pages(self, rows: list[dict], sort: str, limit: int) -> list[str]:
        ids: list[str] = []
        cursor = None
        for _ in range(len(rows) + 2):
            page = self.feed(rows, sort=sort, cursor=cursor, limit=limit)
            ids.extend(item.id for item in page.items)
            cursor = page.next_cursor
            if cursor is None:
                return ids
        self.fail("Pagination did not finish.")

    def test_first_page_has_the_requested_size(self):
        rows = [idea_row(index) for index in range(60)]
        for sort in ("recommended", "new"):
            with self.subTest(sort=sort):
                page = self.feed(rows, sort=sort, limit=20)
                self.assertEqual(len(page.items), 20)
                self.assertIsNotNone(page.next_cursor)

    def test_pages_cover_every_idea_once(self):
        # 250 rows is more than the diversity re-rank window, so this also covers
        # the score-ordered tail that follows the re-ranked leading rows.
        rows = [idea_row(index) for index in range(250)]
        expected = {row["id"] for row in rows}
        for sort in ("recommended", "new"):
            with self.subTest(sort=sort):
                ids = self.all_pages(rows, sort, limit=20)
                self.assertEqual(len(ids), len(expected))
                self.assertEqual(set(ids), expected)

    def test_new_sort_is_newest_first(self):
        rows = [idea_row(index) for index in range(30)]
        ids = self.all_pages(rows, "new", limit=10)
        self.assertEqual(ids, [row["id"] for row in rows])

    def test_last_page_has_no_cursor(self):
        rows = [idea_row(index) for index in range(5)]
        page = self.feed(rows, sort="recommended", limit=20)
        self.assertEqual(len(page.items), 5)
        self.assertIsNone(page.next_cursor)

    def test_empty_feed(self):
        page = self.feed([], sort="recommended")
        self.assertEqual(page.items, [])
        self.assertIsNone(page.next_cursor)

    def test_invalid_cursor_is_rejected(self):
        rows = [idea_row(index) for index in range(30)]
        with self.assertRaises(HTTPException) as caught:
            self.feed(rows, sort="new", cursor="not-a-cursor")
        self.assertEqual(caught.exception.status_code, 422)

    def test_cursor_from_another_sort_is_rejected(self):
        rows = [idea_row(index) for index in range(30)]
        cursor = encode_cursor({"offset": 10, "sort": "new"})
        with self.assertRaises(HTTPException) as caught:
            self.feed(rows, sort="recommended", cursor=cursor)
        self.assertEqual(caught.exception.status_code, 422)


if __name__ == "__main__":
    unittest.main()
