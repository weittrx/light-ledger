"""Password hashing and HS256 JWT helpers implemented with the standard library."""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time
from typing import Any

PBKDF2_ITERATIONS = 210_000
TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60


class TokenError(ValueError):
    """Raised when a JWT is malformed, expired, or has an invalid signature."""


def _b64encode(raw: bytes) -> str:
    return base64.urlsafe_b64encode(raw).rstrip(b"=").decode("ascii")


def _b64decode(value: str) -> bytes:
    padding = "=" * (-len(value) % 4)
    try:
        return base64.urlsafe_b64decode((value + padding).encode("ascii"))
    except (ValueError, UnicodeEncodeError) as exc:
        raise TokenError("令牌编码无效") from exc


def hash_password(password: str) -> str:
    """Return a salted PBKDF2-HMAC-SHA256 password hash."""
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS
    )
    return (
        f"pbkdf2_sha256${PBKDF2_ITERATIONS}$"
        f"{_b64encode(salt)}${_b64encode(digest)}"
    )


def verify_password(password: str, stored_hash: str) -> bool:
    """Verify a password against the stored salted hash in constant time."""
    try:
        scheme, iteration_text, salt_text, digest_text = stored_hash.split("$", 3)
        if scheme != "pbkdf2_sha256":
            return False
        iterations = int(iteration_text)
        salt = _b64decode(salt_text)
        expected = _b64decode(digest_text)
    except (ValueError, TokenError):
        return False

    actual = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt, iterations
    )
    return hmac.compare_digest(actual, expected)


def _json_segment(payload: dict[str, Any]) -> str:
    raw = json.dumps(
        payload, ensure_ascii=False, separators=(",", ":"), sort_keys=True
    ).encode("utf-8")
    return _b64encode(raw)


def create_access_token(
    user_id: int,
    username: str,
    secret: str,
    ttl_seconds: int = TOKEN_TTL_SECONDS,
) -> str:
    """Create a signed HS256 JWT containing the user id and expiry."""
    now = int(time.time())
    header = _json_segment({"alg": "HS256", "typ": "JWT"})
    payload = _json_segment(
        {
            "sub": str(user_id),
            "username": username,
            "iat": now,
            "exp": now + ttl_seconds,
        }
    )
    signing_input = f"{header}.{payload}".encode("ascii")
    signature = hmac.new(
        secret.encode("utf-8"), signing_input, hashlib.sha256
    ).digest()
    return f"{header}.{payload}.{_b64encode(signature)}"


def decode_access_token(token: str, secret: str) -> dict[str, Any]:
    """Validate and decode an HS256 JWT."""
    try:
        header_text, payload_text, signature_text = token.split(".")
    except ValueError as exc:
        raise TokenError("令牌格式无效") from exc

    signing_input = f"{header_text}.{payload_text}".encode("ascii")
    expected_signature = hmac.new(
        secret.encode("utf-8"), signing_input, hashlib.sha256
    ).digest()
    try:
        provided_signature = _b64decode(signature_text)
    except TokenError as exc:
        raise TokenError("令牌签名无效") from exc

    if not hmac.compare_digest(provided_signature, expected_signature):
        raise TokenError("令牌签名无效")

    try:
        header = json.loads(_b64decode(header_text).decode("utf-8"))
        payload = json.loads(_b64decode(payload_text).decode("utf-8"))
    except (ValueError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise TokenError("令牌内容无效") from exc

    if header.get("alg") != "HS256" or header.get("typ") != "JWT":
        raise TokenError("令牌算法无效")
    if not isinstance(payload, dict):
        raise TokenError("令牌载荷无效")
    if int(payload.get("exp", 0)) <= int(time.time()):
        raise TokenError("登录状态已失效")
    if not str(payload.get("sub", "")).isdigit():
        raise TokenError("令牌用户无效")
    return payload

