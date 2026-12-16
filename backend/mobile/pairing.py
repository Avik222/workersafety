import secrets
import time
from dataclasses import dataclass
from typing import Literal

PairingStep = Literal["waiting", "phone_opened", "worker_chosen", "connected"]


@dataclass
class PairingChallenge:
    pair_token: str
    manual_code: str
    created_at: float
    expires_at: float
    used: bool = False
    step: PairingStep = "waiting"
    worker_id: str | None = None


class PairingManager:
    def __init__(
        self,
        ttl_s: int,
        max_attempts: int,
        window_s: int,
    ) -> None:
        self._ttl_s = ttl_s
        self._max_attempts = max_attempts
        self._window_s = window_s
        self._current: PairingChallenge | None = None
        self._attempts: list[float] = []

    def get_or_create_active(self, force_new: bool = False) -> PairingChallenge:
        now = time.monotonic()
        if (
            not force_new
            and self._current is not None
            and not self._current.used
            and now < self._current.expires_at
        ):
            return self._current
        pair_token = secrets.token_urlsafe(24)
        manual_code = f"{secrets.randbelow(1000000):06d}"
        self._current = PairingChallenge(
            pair_token=pair_token,
            manual_code=manual_code,
            created_at=now,
            expires_at=now + self._ttl_s,
        )
        return self._current

    def get_status(self) -> PairingChallenge:
        return self.get_or_create_active(force_new=False)

    def remaining_seconds(self) -> int:
        ch = self.get_or_create_active(force_new=False)
        return max(0, int(ch.expires_at - time.monotonic()))

    def update_step(
        self,
        *,
        token: str = "",
        code: str = "",
        step: PairingStep,
        worker_id: str | None = None,
    ) -> bool:
        ch = self._current
        if ch is None or time.monotonic() >= ch.expires_at:
            return False
        matches_token = bool(token and secrets.compare_digest(token, ch.pair_token))
        matches_code = bool(code and secrets.compare_digest(code, ch.manual_code))
        if not (matches_token or matches_code):
            return False
        ch.step = step
        if worker_id is not None:
            ch.worker_id = worker_id
        return True

    def check_rate_limit(self) -> bool:
        now = time.monotonic()
        cutoff = now - self._window_s
        self._attempts = [t for t in self._attempts if t > cutoff]
        if len(self._attempts) >= self._max_attempts:
            return False
        self._attempts.append(now)
        return True

    def consume(self, *, pair_token: str = "", code: str = "", worker_id: str = "") -> bool:
        ch = self._current
        if ch is None or ch.used or time.monotonic() >= ch.expires_at:
            return False
        matches_token = bool(
            pair_token and secrets.compare_digest(pair_token, ch.pair_token)
        )
        matches_code = bool(code and secrets.compare_digest(code, ch.manual_code))
        if not (matches_token or matches_code):
            return False
        ch.used = True
        ch.step = "connected"
        if worker_id:
            ch.worker_id = worker_id
        return True
