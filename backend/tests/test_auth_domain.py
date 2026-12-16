import unittest
from copy import deepcopy
from time import time

import jwt
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from app.core.auth import get_current_user, get_optional_current_user
from app.core.config import Settings, get_settings


class EmailDomainRestrictionTests(unittest.TestCase):
    def setUp(self):
        self.tenant_id = "a3000000-0000-0000-0000-000000000001"
        self.session_id = "a3000000-0000-0000-0000-000000000002"
        self.settings = Settings(
            _env_file=None,
            allowed_email_domain="ecc.ac.jp",
            allowed_student_tenant_id=self.tenant_id,
            supabase_auth_issuer="http://localhost:54321/auth/v1",
            supabase_jwt_secret="local-test-only-key-0123456789abcdef",
        )
        app = FastAPI()
        app.dependency_overrides[get_settings] = lambda: self.settings

        @app.get("/protected")
        def protected(user=Depends(get_current_user)):
            return {"user_id": str(user.id)}

        @app.get("/public")
        def public(user=Depends(get_optional_current_user)):
            return {"student": user is not None}

        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def claims(self, email="tester@ecc.ac.jp") -> dict:
        return {
            "sub": "a3000000-0000-0000-0000-000000000004",
            "role": "authenticated",
            "email": email,
            "session_id": self.session_id,
            "iss": self.settings.jwt_issuer,
            "aud": self.settings.jwt_audience,
            "exp": int(time()) + 300,
            "app_metadata": {
                "verified_student": {
                    "provider": "azure",
                    "tenant_id": self.tenant_id,
                    "session_id": self.session_id,
                    "email": email,
                },
            },
        }

    def headers(self, claims, secret=None):
        token = jwt.encode(claims, secret or self.settings.supabase_jwt_secret, algorithm="HS256")
        return {"Authorization": f"Bearer {token}"}

    def assert_guest_only(self, claims):
        headers = self.headers(claims)
        self.assertEqual(self.client.get("/protected", headers=headers).status_code, 403)
        public = self.client.get("/public", headers=headers)
        self.assertEqual(public.status_code, 200)
        self.assertEqual(public.json(), {"student": False})

    def test_verified_student_session_is_accepted(self):
        claims = self.claims("tester@ECC.AC.JP")
        response = self.client.get("/protected", headers=self.headers(claims))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"user_id": claims["sub"]})

    def test_non_school_domains_are_guest_only(self):
        for email in ("tester@gmail.com", "tester@ecc.ac.jp.example", "tester@sub.ecc.ac.jp"):
            with self.subTest(email=email):
                self.assert_guest_only(self.claims(email))

    def test_school_email_and_user_metadata_do_not_prove_student_eligibility(self):
        claims = self.claims()
        verification = claims["app_metadata"].pop("verified_student")
        claims["app_metadata"]["providers"] = ["azure"]
        claims["user_metadata"] = {"verified_student": verification}
        self.assert_guest_only(claims)

    def test_student_record_must_match_provider_tenant_session_and_email(self):
        valid_claims = self.claims()
        for field, value in {
            "provider": "email",
            "tenant_id": "00000000-0000-0000-0000-000000000001",
            "session_id": "00000000-0000-0000-0000-000000000002",
            "email": "different@ecc.ac.jp",
        }.items():
            with self.subTest(field=field):
                claims = deepcopy(valid_claims)
                claims["app_metadata"]["verified_student"][field] = value
                self.assert_guest_only(claims)

    def test_protected_api_fails_closed_without_tenant_configuration(self):
        self.settings.allowed_student_tenant_id = None
        self.assert_guest_only(self.claims())

    def test_missing_token_guest_access_and_protected_rejection(self):
        self.assertEqual(self.client.get("/public").json(), {"student": False})
        self.assertEqual(self.client.get("/protected").status_code, 401)

    def test_invalid_signature_expiry_issuer_and_audience_are_rejected(self):
        for patch, secret in (
            ({}, "another-local-test-key-0123456789abc"),
            ({"exp": int(time()) - 120}, None),
            ({"iss": "https://other.example/auth/v1"}, None),
            ({"aud": "another-api"}, None),
        ):
            with self.subTest(patch=patch, wrong_key=secret is not None):
                claims = self.claims() | patch
                self.assertEqual(
                    self.client.get("/protected", headers=self.headers(claims, secret)).status_code,
                    401,
                )

    def test_local_auth_issuer_is_separate_from_docker_service_url(self):
        settings = Settings(
            _env_file=None,
            supabase_url="http://host.docker.internal:54321",
            supabase_auth_issuer="http://localhost:54321/auth/v1",
        )

        self.assertEqual(settings.jwt_issuer, "http://localhost:54321/auth/v1")
        self.assertEqual(
            settings.jwt_keys_url,
            "http://host.docker.internal:54321/auth/v1/.well-known/jwks.json",
        )


if __name__ == "__main__":
    unittest.main()
