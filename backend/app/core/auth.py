from functools import lru_cache
from typing import Any
from uuid import UUID

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import PyJWKClient
from pydantic import BaseModel

from app.core.config import Settings, get_settings
from app.core.http import request_http


class SupabaseJWKClient(PyJWKClient):
    def fetch_data(self) -> dict[str, Any]:
        response = request_http("GET", self.uri, timeout=self.timeout)
        response.raise_for_status()
        data = response.json()
        if not isinstance(data, dict):
            raise ValueError("Invalid JWKS response")
        if self.jwk_set_cache is not None:
            self.jwk_set_cache.put(data)
        return data

_bearer = HTTPBearer(auto_error=False)


class AuthenticatedUser(BaseModel):
    id: UUID
    email: str
    claims: dict[str, Any]


@lru_cache(maxsize=4)
def _jwks_client(url: str) -> PyJWKClient:
    return SupabaseJWKClient(url, cache_keys=True, timeout=5)


def _invalid_token() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="A valid ECC account session is required",
        headers={"WWW-Authenticate": "Bearer"},
    )


def _decode_token(token: str, settings: Settings) -> dict[str, Any]:
    try:
        algorithm = jwt.get_unverified_header(token).get("alg")
    except jwt.InvalidTokenError as exc:
        raise _invalid_token() from exc

    # Supabase's legacy JWT secret signs HS256 tokens. Newer projects use
    # asymmetric keys (RS256/ES256), which must be verified against JWKS even
    # when the integration also provides the legacy secret.
    if algorithm == "HS256":
        if not settings.supabase_jwt_secret:
            raise _invalid_token()
        key: Any = settings.supabase_jwt_secret
        algorithms = ["HS256"]
    elif algorithm in {"ES256", "RS256", "EdDSA"}:
        if not settings.supabase_url:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Authentication verification is not configured",
            )
        try:
            signing_key = _jwks_client(settings.jwt_keys_url).get_signing_key_from_jwt(token)
        except Exception as exc:
            raise _invalid_token() from exc
        key = signing_key.key
        algorithms = [algorithm]
    else:
        raise _invalid_token()

    try:
        claims = jwt.decode(
            token,
            key,
            algorithms=algorithms,
            audience=settings.jwt_audience,
            issuer=settings.jwt_issuer,
            options={"require": ["exp", "sub", "iss", "aud"]},
            leeway=30,
        )
    except jwt.InvalidTokenError as exc:
        raise _invalid_token() from exc
    return claims


def _user_from_claims(claims: dict[str, Any], settings: Settings) -> AuthenticatedUser:
    email = claims.get("email")
    subject = claims.get("sub")
    domain = settings.allowed_email_domain.strip().lstrip("@").lower()
    local_part, separator, email_domain = email.rpartition("@") if isinstance(email, str) else ("", "", "")
    if (
        claims.get("role") != "authenticated"
        or not isinstance(email, str)
        or not isinstance(subject, str)
        or not separator
        or not local_part
        or "@" in local_part
        or not domain
        or email_domain.lower() != domain
    ):
        raise _invalid_token()
    try:
        user_id = UUID(subject)
    except ValueError as exc:
        raise _invalid_token() from exc
    return AuthenticatedUser(id=user_id, email=email, claims=claims)


def get_optional_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer),
    settings: Settings = Depends(get_settings),
) -> AuthenticatedUser | None:
    if credentials is None:
        return None
    claims = _decode_token(credentials.credentials, settings)
    return _user_from_claims(claims, settings)


def get_current_user(
    user: AuthenticatedUser | None = Depends(get_optional_current_user),
) -> AuthenticatedUser:
    if user is None:
        raise _invalid_token()
    return user

