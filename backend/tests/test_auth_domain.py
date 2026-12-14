import unittest
from uuid import UUID

from fastapi import HTTPException

from app.core.auth import _user_from_claims
from app.core.config import Settings


class EmailDomainRestrictionTests(unittest.TestCase):
    def claims(self, email: str) -> dict[str, str]:
        return {
            "sub": str(UUID("a3000000-0000-0000-0000-000000000004")),
            "role": "authenticated",
            "email": email,
        }

    def test_ecc_email_is_accepted(self):
        settings = Settings(
            _env_file=None,
            app_env="development",
        )

        user = _user_from_claims(self.claims("tester@ecc.ac.jp"), settings)

        self.assertEqual(user.email, "tester@ecc.ac.jp")

    def test_non_ecc_email_is_rejected(self):
        settings = Settings(
            _env_file=None,
            app_env="development",
        )

        with self.assertRaises(HTTPException):
            _user_from_claims(self.claims("tester@gmail.com"), settings)

    def test_non_ecc_email_is_rejected_in_production(self):
        settings = Settings(
            _env_file=None,
            app_env="production",
        )

        with self.assertRaises(HTTPException):
            _user_from_claims(self.claims("tester@gmail.com"), settings)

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
