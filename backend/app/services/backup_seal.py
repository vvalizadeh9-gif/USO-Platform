"""The sealed file format of UEP's own copies (UEP-98).

A nightly copy is made with nobody present, so UEP must be able to lock it, and
a password kept on the server would open every copy for whoever reads the
server. So the password makes a key pair (Argon2id, then X25519) and UEP keeps
only the public half: it can lock, and only the password can open.

A file is ``MAGIC`` and then sealed sections, one after the other. A section is

    4 bytes   length of the heading
    heading   JSON: what it is, the salt, the public key, a one-time public key
    frames    4 bytes length (top bit set on the last one), then AES-256-GCM

A frame's number is its nonce and the heading is authenticated with each one, so
a changed, missing, swapped or cut-off frame is an error, never wrong data.
"""
from __future__ import annotations

import hashlib
import json
import math
import os
from collections.abc import Iterable, Iterator

from argon2.low_level import Type, hash_secret_raw
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.asymmetric.x25519 import X25519PrivateKey, X25519PublicKey
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.hashes import SHA256
from cryptography.hazmat.primitives.kdf.hkdf import HKDF

MAGIC = b"UEP-COPY-1\n"
FRAME = 1024 * 1024
TAG = 16
LAST = 1 << 31
LONGEST_HEADING = 64 * 1024


class NotACopy(Exception):
    """Not a file of UEP, damaged, or not complete."""


class WrongPassword(Exception):
    pass


def _private(password: str, salt: bytes) -> X25519PrivateKey:
    return X25519PrivateKey.from_private_bytes(hash_secret_raw(
        password.encode(), salt, time_cost=3, memory_cost=64 * 1024, parallelism=1, hash_len=32, type=Type.ID))


def new_key(password: str) -> tuple[str, str]:
    """(salt, public key) for this password, both safe to keep."""
    salt = os.urandom(16)
    return salt.hex(), _private(password, salt).public_key().public_bytes_raw().hex()


def _cipher(shared: bytes, once: bytes, public: bytes) -> AESGCM:
    return AESGCM(HKDF(SHA256(), 32, salt=None, info=b"uep-copy" + once + public).derive(shared))


def sealed_size(heading: bytes, plain: int) -> int:
    return 4 + len(heading) + plain + max(1, math.ceil(plain / FRAME)) * (4 + TAG)


class Section:
    """One section to write. ``heading`` is known before the content."""

    def __init__(self, salt: str, public: str, about: dict) -> None:
        once = X25519PrivateKey.generate()
        once_public = once.public_key().public_bytes_raw()
        self.heading = json.dumps({**about, "salt": salt, "public": public, "once": once_public.hex()}).encode()
        their = bytes.fromhex(public)
        self._cipher = _cipher(once.exchange(X25519PublicKey.from_public_bytes(their)), once_public, their)

    def write(self, content: Iterable[bytes]) -> Iterator[bytes]:
        yield len(self.heading).to_bytes(4, "big") + self.heading
        about = hashlib.sha256(self.heading).digest()
        held, number = bytearray(), 0
        for piece in content:
            held += piece
            # One full frame is held back: only the end says which is the last.
            while len(held) > FRAME:
                yield self._frame(bytes(held[:FRAME]), number, False, about)
                del held[:FRAME]
                number += 1
        yield self._frame(bytes(held), number, True, about)

    def _frame(self, plain: bytes, number: int, last: bool, about: bytes) -> bytes:
        sealed = self._cipher.encrypt(number.to_bytes(12, "big"), plain, about + bytes([last]))
        return (len(sealed) | (LAST if last else 0)).to_bytes(4, "big") + sealed


class Source:
    """Reads exact amounts from parts of any size."""

    def __init__(self, parts: Iterable[bytes]) -> None:
        self._parts, self._held = iter(parts), bytearray()

    def take(self, count: int) -> bytes:
        while len(self._held) < count:
            part = next(self._parts, None)
            if part is None:
                raise NotACopy("This file is not complete. Download it again.")
            self._held += part
        out = bytes(self._held[:count])
        del self._held[:count]
        return out


DAMAGED = "This file is damaged. Use another copy."
NOT_OURS = "This is not a copy made by UEP."


def read_magic(source: Source) -> None:
    if source.take(len(MAGIC)) != MAGIC:
        raise NotACopy(NOT_OURS)


def read_section(source: Source, password: str) -> tuple[dict, Iterator[bytes]]:
    """The heading, and the content as it is read. Raises at the first wrong byte."""
    length = int.from_bytes(source.take(4), "big")
    if length > LONGEST_HEADING:
        raise NotACopy(DAMAGED)
    raw = source.take(length)
    try:
        heading = json.loads(raw)
        salt, public, once = (bytes.fromhex(heading[k]) for k in ("salt", "public", "once"))
    except (ValueError, KeyError, TypeError):
        raise NotACopy(DAMAGED) from None
    private = _private(password, salt)
    if private.public_key().public_bytes_raw() != public:
        raise WrongPassword
    cipher = _cipher(private.exchange(X25519PublicKey.from_public_bytes(once)), once, public)
    about = hashlib.sha256(raw).digest()

    def content() -> Iterator[bytes]:
        number, last = 0, False
        while not last:
            head = int.from_bytes(source.take(4), "big")
            last, size = bool(head & LAST), head & (LAST - 1)
            if size > FRAME + TAG:
                raise NotACopy(DAMAGED)
            try:
                yield cipher.decrypt(number.to_bytes(12, "big"), source.take(size), about + bytes([last]))
            except InvalidTag:
                raise NotACopy(DAMAGED) from None
            number += 1

    return heading, content()
