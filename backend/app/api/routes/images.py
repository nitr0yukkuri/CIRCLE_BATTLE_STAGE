from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from pydantic import BaseModel
from app.core.db_types import Connection

from app.api.routes.ideas import get_idea_by_id
from app.core.auth import AuthenticatedUser, get_current_user, get_optional_current_user
from app.core.database import get_authenticated_db_connection, get_optional_db_connection
from app.core.storage import create_signed_read_url, create_upload_url

router=APIRouter(tags=["idea images"])


class ImageUploadUrlRequest(BaseModel):
    content_type: Literal["image/jpeg","image/png","image/webp"]


class ImageUploadUrlResponse(BaseModel):
    storage_path: str
    position: int
    upload_url: str
    token: str
    max_bytes: int


class ImageReadUrlResponse(BaseModel):
    signed_url: str
    expires_in: int


class ImagePathResponse(BaseModel):
    storage_path: str
    max_bytes: int


def _require_image_owner(connection: Connection, idea_id: UUID, user_id: UUID) -> None:
    idea=connection.execute("select author_id,deleted_at from public.ideas where id=%s",(idea_id,)).fetchone()
    if idea is None or idea["deleted_at"] is not None:
        raise HTTPException(status_code=404,detail="Idea not found")
    if idea["author_id"]!=user_id:
        raise HTTPException(status_code=403,detail="Only the idea owner can add images")


@router.post("/ideas/{idea_id}/images/upload-path",response_model=ImagePathResponse)
def create_idea_image_upload_path(
    idea_id: UUID,
    body: ImageUploadUrlRequest,
    user: AuthenticatedUser=Depends(get_current_user),
    connection: Connection=Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    _require_image_owner(connection,idea_id,user.id)
    extension={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[body.content_type]
    # No image row is created until the browser has uploaded the file.
    return {"storage_path":f"{user.id}/{idea_id}/{uuid4().hex}.{extension}","max_bytes":10*1024*1024}


@router.get("/ideas/{idea_id}/images/{position}/path",response_model=ImagePathResponse)
def get_idea_image_path(
    idea_id: UUID,
    position: int=Path(ge=0,le=4),
    user: AuthenticatedUser|None=Depends(get_optional_current_user),
    connection: Connection=Depends(get_optional_db_connection, scope="function"),
) -> dict:
    get_idea_by_id(str(idea_id),user,connection)
    image=connection.execute("select storage_path from public.idea_images where idea_id=%s and position=%s",(idea_id,position)).fetchone()
    if image is None:
        raise HTTPException(status_code=404,detail="Idea image not found")
    return {"storage_path":image["storage_path"],"max_bytes":10*1024*1024}


@router.post("/ideas/{idea_id}/images/upload-url",response_model=ImageUploadUrlResponse)
def create_idea_image_upload_url(
    idea_id: UUID,
    body: ImageUploadUrlRequest,
    user: AuthenticatedUser=Depends(get_current_user),
    connection: Connection=Depends(get_authenticated_db_connection, scope="function"),
) -> dict:
    idea=connection.execute("select author_id,deleted_at from public.ideas where id=%s for update",(idea_id,)).fetchone()
    if idea is None or idea["deleted_at"] is not None:
        raise HTTPException(status_code=404,detail="Idea not found")
    if idea["author_id"]!=user.id:
        raise HTTPException(status_code=403,detail="Only the idea owner can add images")
    positions={row["position"] for row in connection.execute("select position from public.idea_images where idea_id=%s",(idea_id,)).fetchall()}
    if len(positions)>=5:
        raise HTTPException(status_code=409,detail="An idea can contain up to five images")
    position=next(slot for slot in range(5) if slot not in positions)
    extension={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[body.content_type]
    path=f"{user.id}/{idea_id}/{uuid4().hex}.{extension}"
    signed=create_upload_url("idea-images",path,body.content_type)
    connection.execute("insert into public.idea_images(idea_id,storage_path,position) values (%s,%s,%s)",(idea_id,path,position))
    return {"storage_path":path,"position":position,**signed,"max_bytes":10*1024*1024}


@router.get("/ideas/{idea_id}/images/{position}/signed-url",response_model=ImageReadUrlResponse)
def get_idea_image_url(
    idea_id: UUID,
    position: int=Path(ge=0,le=4),
    user: AuthenticatedUser|None=Depends(get_optional_current_user),
    connection: Connection=Depends(get_optional_db_connection, scope="function"),
) -> dict:
    get_idea_by_id(str(idea_id),user,connection)
    image=connection.execute("select storage_path from public.idea_images where idea_id=%s and position=%s",(idea_id,position)).fetchone()
    if image is None:
        raise HTTPException(status_code=404,detail="Idea image not found")
    return {"signed_url":create_signed_read_url("idea-images",image["storage_path"],3600),"expires_in":3600}
