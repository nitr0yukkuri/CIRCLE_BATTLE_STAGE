from datetime import datetime
from uuid import uuid4

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field
from app.core.db_types import Connection

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.database import get_authenticated_db_connection

router = APIRouter(prefix="/me", tags=["profile"])


class MeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    public_id: str
    anonymous_name: str
    avatar_path: str | None
    username: str | None
    full_name: str | None
    department: str | None
    share_full_name_with_team: bool
    share_department_with_team: bool
    created_at: datetime


class MeUpdate(BaseModel):
    username: str | None = Field(default=None, min_length=1, max_length=32)
    full_name: str | None = Field(default=None, max_length=100)
    department: str | None = Field(default=None, max_length=100)
    avatar_path: str | None = Field(default=None, max_length=500)
    share_full_name_with_team: bool | None = None
    share_department_with_team: bool | None = None


def _ensure_profile(connection: Connection, user_id: str) -> None:
    alias = f"匿名ユーザー-{uuid4().hex[:6]}"
    connection.execute(
        "INSERT INTO public.profiles (user_id, anonymous_name) VALUES (%s, %s) ON CONFLICT (user_id) DO NOTHING",
        (user_id, alias),
    )
    connection.execute(
        "INSERT INTO public.private_profiles (user_id) VALUES (%s) ON CONFLICT (user_id) DO NOTHING",
        (user_id,),
    )


def _load_me(connection: Connection, user_id: str) -> dict:
    _ensure_profile(connection, user_id)
    row = connection.execute(
        """
        SELECT p.public_id::text AS public_id, p.anonymous_name, p.avatar_path,
               p.created_at, pp.username, pp.full_name, pp.department,
               pp.share_full_name_with_team, pp.share_department_with_team
        FROM public.profiles p
        JOIN public.private_profiles pp USING (user_id)
        WHERE p.user_id = %s
        """,
        (user_id,),
    ).fetchone()
    if row is None:
        raise RuntimeError("Profile creation did not produce a profile")
    return row


@router.get("", response_model=MeResponse)
def get_me(
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    return _load_me(connection, str(user.id))


@router.patch("", response_model=MeResponse)
def update_me(
    update: MeUpdate,
    user: AuthenticatedUser = Depends(get_current_user),
    connection: Connection = Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    _ensure_profile(connection, str(user.id))
    changes = update.model_dump(exclude_unset=True)
    public_fields = {"avatar_path"}
    private_fields = {
        "username",
        "full_name",
        "department",
        "share_full_name_with_team",
        "share_department_with_team",
    }
    for column, value in changes.items():
        if column in public_fields:
            connection.execute(
                f"UPDATE public.profiles SET {column} = %s WHERE user_id = %s",
                (value, user.id),
            )
        elif column in private_fields:
            connection.execute(
                f"UPDATE public.private_profiles SET {column} = %s WHERE user_id = %s",
                (value, user.id),
            )
    return _load_me(connection, str(user.id))
