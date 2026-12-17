from urllib.parse import parse_qs, quote, urlsplit

import httpx
from fastapi import HTTPException

from app.core.config import get_settings
from app.core.http import request_http


def _storage_request(method: str, path: str, *, json_body: dict | None = None) -> dict:
    settings=get_settings()
    if not settings.supabase_url or not settings.supabase_service_role_key:
        raise HTTPException(status_code=503,detail="Private file storage is not configured")
    url=f"{settings.supabase_url.rstrip('/')}/storage/v1/{path.lstrip('/')}"
    headers={"Authorization":f"Bearer {settings.supabase_service_role_key}","apikey":settings.supabase_service_role_key}
    try:
        response=request_http(method,url,headers=headers,json=json_body,timeout=10)
        response.raise_for_status()
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=503,detail="File storage timed out") from exc
    except httpx.HTTPStatusError as exc:
        # Do not forward storage responses that might expose internal details.
        raise HTTPException(status_code=503,detail="File storage request failed") from exc
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=503,detail="File storage is unavailable") from exc
    try:
        return response.json()
    except ValueError as exc:
        raise HTTPException(status_code=503,detail="File storage returned an invalid response") from exc


def _encoded_path(path: str) -> str:
    return "/".join(quote(segment,safe="") for segment in path.split("/"))


def create_upload_url(bucket: str, path: str, content_type: str) -> dict[str,str]:
    result=_storage_request("POST",f"object/upload/sign/{bucket}/{_encoded_path(path)}",json_body={"upsert":False,"contentType":content_type})
    signed=result.get("url") or result.get("signedURL") or result.get("signedUrl")
    if not isinstance(signed,str):
        raise HTTPException(status_code=503,detail="File storage did not return a signed upload URL")
    # The Storage REST endpoint normally puts the token in the URL query.
    token=result.get("token") or parse_qs(urlsplit(signed).query).get("token", [None])[0]
    if not isinstance(token,str) or not token:
        raise HTTPException(status_code=503,detail="File storage did not return a signed upload URL")
    settings=get_settings()
    if signed.startswith("http"):
        upload_url=signed
    elif signed.startswith("/storage/v1/"):
        upload_url=f"{settings.supabase_url.rstrip('/')}{signed}"
    else:
        upload_url=f"{settings.supabase_url.rstrip('/')}/storage/v1{signed if signed.startswith('/') else '/'+signed}"
    return {"upload_url":upload_url,"token":token}


def create_signed_read_url(bucket: str, path: str, expires_in: int = 3600) -> str:
    result=_storage_request("POST",f"object/sign/{bucket}/{_encoded_path(path)}",json_body={"expiresIn":expires_in})
    signed=result.get("signedURL") or result.get("signedUrl") or result.get("url")
    if not isinstance(signed,str):
        raise HTTPException(status_code=503,detail="File storage did not return a signed URL")
    settings=get_settings()
    if signed.startswith("http"):
        return signed
    if signed.startswith("/storage/v1/"):
        return f"{settings.supabase_url.rstrip('/')}{signed}"
    return f"{settings.supabase_url.rstrip('/')}/storage/v1{signed if signed.startswith('/') else '/'+signed}"


def upload_private_file(bucket: str, path: str, content: bytes, content_type: str) -> None:
    settings=get_settings()
    if not settings.supabase_url or not settings.supabase_service_role_key:
        raise HTTPException(status_code=503,detail="Private file storage is not configured")
    url=f"{settings.supabase_url.rstrip('/')}/storage/v1/object/{bucket}/{_encoded_path(path)}"
    headers={
        "Authorization":f"Bearer {settings.supabase_service_role_key}",
        "apikey":settings.supabase_service_role_key,
        "Content-Type":content_type,
        "x-upsert":"true",
    }
    try:
        response=request_http("PUT",url,headers=headers,content=content,timeout=20)
        response.raise_for_status()
    except httpx.TimeoutException as exc:
        raise HTTPException(status_code=503,detail="File storage timed out") from exc
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=503,detail="File storage is unavailable") from exc
