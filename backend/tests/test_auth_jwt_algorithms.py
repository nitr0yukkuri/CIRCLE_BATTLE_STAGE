import time
import unittest
from types import SimpleNamespace
from unittest.mock import patch
from uuid import UUID

import jwt
from cryptography.hazmat.primitives.asymmetric import ec

from app.core.auth import _decode_token
from app.core.config import Settings


class SupabaseJwtAlgorithmTests(unittest.TestCase):
    def setUp(self):
        self.issuer = "https://project.supabase.co/auth/v1"
        self.legacy_secret = "legacy-secret-for-tests-only-32bytes"
        self.claims = {
            "sub": str(UUID("a3000000-0000-0000-0000-000000000004")),
            "role": "authenticated",
            "email": "tester@ecc.ac.jp",
            "aud": "authenticated",
            "iss": self.issuer,
            "exp": int(time.time()) + 60,
        }
        self.settings = Settings(
            _env_file=None,
            supabase_url="https://project.supabase.co",
            supabase_jwt_secret=self.legacy_secret,
        )

    def test_hs256_uses_the_legacy_jwt_secret(self):
        token = jwt.encode(self.claims, self.legacy_secret, algorithm="HS256")

        decoded = _decode_token(token, self.settings)

        self.assertEqual(decoded["sub"], self.claims["sub"])

    def test_es256_uses_jwks_even_when_legacy_secret_is_configured(self):
        private_key = ec.generate_private_key(ec.SECP256R1())
        token = jwt.encode(
            self.claims,
            private_key,
            algorithm="ES256",
            headers={"kid": "test-key"},
        )
        signing_key = SimpleNamespace(key=private_key.public_key())

        with patch("app.core.auth._jwks_client") as jwks_client:
            jwks_client.return_value.get_signing_key_from_jwt.return_value = signing_key

            decoded = _decode_token(token, self.settings)

        self.assertEqual(decoded["sub"], self.claims["sub"])
        jwks_client.assert_called_once_with(self.settings.jwt_keys_url)


if __name__ == "__main__":
    unittest.main()
