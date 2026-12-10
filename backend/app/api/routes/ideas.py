from fastapi import APIRouter
from pydantic import BaseModel

router = APIRouter(prefix="/ideas", tags=["ideas"])


class IdeaFeedPage(BaseModel):
    items: list[dict[str, object]]
    next_cursor: str | None = None


@router.get("/feed", response_model=IdeaFeedPage)
def get_idea_feed() -> IdeaFeedPage:
    # Public read endpoint; persistence and ranking are added with the database migration.
    return IdeaFeedPage(items=[])
