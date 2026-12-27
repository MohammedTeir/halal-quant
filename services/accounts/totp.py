"""Stdlib RFC 6238 TOTP, Encrypt-then-MAC secret storage, and single-use recovery codes."""

import base64
import binascii
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote

TOTP_PERIOD = 30
TOTP_DIGITS = 6
RECOVERY_ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"
RECOVERY_COUNT = 10


def _decode_key(key_b64: str) -> bytes:
    raw_value = (key_b64 or "").strip()
    if not raw_value:
        raise ValueError("TOTP_ENCRYPTION_KEY is not configured")
    padded = raw_value + "=" * (-len(raw_value) % 4)
    try:
        key = base64.urlsafe_b64decode(padded.encode("ascii"))
    except (ValueError, binascii.Error) as exc:
        raise ValueError("TOTP_ENCRYPTION_KEY must be valid base64 encoding 32 bytes") from exc
    if len(key) != 32:
        raise ValueError("TOTP_ENCRYPTION_KEY must decode to exactly 32 bytes")
    return key


def validate_encryption_key(key_b64: str) -> bool:
    if not (key_b64 or "").strip():
        return False
    _decode_key(key_b64)
    return True


def _derive_subkeys(master: bytes) -> tuple[bytes, bytes]:
    enc_key = hmac.new(master, b"hq-totp-enc-v1", hashlib.sha256).digest()
    mac_key = hmac.new(master, b"hq-totp-mac-v1", hashlib.sha256).digest()
    return enc_key, mac_key


def _keystream(enc_key: bytes, nonce: bytes, length: int) -> bytes:
    out = bytearray()
    counter = 0
    while len(out) < length:
        block = hmac.new(enc_key, nonce + struct.pack(">I", counter), hashlib.sha256).digest()
        out.extend(block)
        counter += 1
    return bytes(out[:length])


def encrypt_secret(secret: str, key_b64: str) -> str:
    master = _decode_key(key_b64)
    enc_key, mac_key = _derive_subkeys(master)
    nonce = secrets.token_bytes(16)
    plaintext = secret.encode("ascii")
    stream = _keystream(enc_key, nonce, len(plaintext))
    ciphertext = bytes(a ^ b for a, b in zip(plaintext, stream, strict=True))
    tag = hmac.new(mac_key, b"hq-totp-v1" + nonce + ciphertext, hashlib.sha256).digest()
    return f"v1:{nonce.hex()}:{ciphertext.hex()}:{tag.hex()}"


def decrypt_secret(stored: str, key_b64: str) -> str:
    master = _decode_key(key_b64)
    parts = (stored or "").split(":")
    if len(parts) != 4 or parts[0] != "v1":
        raise ValueError("Invalid encrypted TOTP secret format")
    try:
        nonce = bytes.fromhex(parts[1])
        ciphertext = bytes.fromhex(parts[2])
        tag = bytes.fromhex(parts[3])
    except ValueError as exc:
        raise ValueError("Invalid encrypted TOTP secret encoding") from exc
    enc_key, mac_key = _derive_subkeys(master)
    expected = hmac.new(mac_key, b"hq-totp-v1" + nonce + ciphertext, hashlib.sha256).digest()
    if not hmac.compare_digest(expected, tag):
        raise ValueError("TOTP secret authentication failed")
    stream = _keystream(enc_key, nonce, len(ciphertext))
    return bytes(a ^ b for a, b in zip(ciphertext, stream, strict=True)).decode("ascii")


def generate_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode("ascii").rstrip("=")


def otpauth_uri(secret: str, email: str, issuer: str = "HALAL QUANT") -> str:
    label = quote(f"{issuer}:{email}", safe=":")
    return (
        f"otpauth://totp/{label}?secret={quote(secret, safe='')}"
        f"&issuer={quote(issuer, safe='')}&algorithm=SHA1&digits={TOTP_DIGITS}&period={TOTP_PERIOD}"
    )


def _decode_base32(secret: str) -> bytes:
    cleaned = secret.strip().replace(" ", "").upper()
    padded = cleaned + "=" * (-len(cleaned) % 8)
    return base64.b32decode(padded.encode("ascii"), casefold=True)


def hotp(secret: str, counter: int, digits: int = TOTP_DIGITS) -> str:
    key = _decode_base32(secret)
    digest_bytes = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    offset = digest_bytes[-1] & 0x0F
    code_int = struct.unpack(">I", digest_bytes[offset : offset + 4])[0] & 0x7FFFFFFF
    return str(code_int % (10**digits)).zfill(digits)


def totp_step(now: float | None = None, period: int = TOTP_PERIOD) -> int:
    return int((time.time() if now is None else now) // period)


def verify_totp(
    secret: str,
    code: str,
    *,
    last_step: int | None = None,
    window: int = 1,
    now: float | None = None,
) -> int | None:
    cleaned = "".join(ch for ch in (code or "") if ch.isdigit())
    if len(cleaned) != TOTP_DIGITS:
        return None
    current = totp_step(now)
    matched: int | None = None
    for delta in range(-window, window + 1):
        step = current + delta
        if step < 0:
            continue
        candidate = hotp(secret, step)
        if hmac.compare_digest(candidate, cleaned):
            if last_step is not None and step <= last_step:
                continue
            matched = step
    return matched


def generate_recovery_codes(count: int = RECOVERY_COUNT) -> list[str]:
    codes: list[str] = []
    seen: set[str] = set()
    while len(codes) < count:
        raw = "".join(secrets.choice(RECOVERY_ALPHABET) for _ in range(12))
        if raw in seen:
            continue
        seen.add(raw)
        codes.append(f"{raw[:4]}-{raw[4:8]}-{raw[8:]}")
    return codes


def normalize_recovery_code(code: str) -> str:
    return "".join(ch for ch in (code or "").upper() if ch.isalnum())
