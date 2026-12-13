import base64
import hashlib
import hmac
import json
import secrets
import threading
import time
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import UTC, datetime

from backend.core.models import PhoneInfo
from backend.mobile.models import MobileSessionInfo


@dataclass
class SessionRecord:
    worker_id: str
    jti: str
    issued_at_s: float
    expires_at_s: float
    paired_at: datetime
    device_label: str | None = None
    last_seen_s: float = 0.0
    last_seen_dt: datetime | None = None
    battery_pct: int | None = None
    charging: bool | None = None
    motion_state: str = "unknown"
    seen_client_ids: deque[str] = field(default_factory=lambda: deque(maxlen=512))
    seen_client_map: dict[str, int | None] = field(default_factory=dict)
    event_timestamps: deque[float] = field(default_factory=deque)


class SessionStore:
    def __init__(
        self,
        token_ttl_s: float,
        stale_after_s: float,
        max_events_per_min: int,
        clock: Callable[[], float] | None = None,
    ) -> None:
        self._secret = secrets.token_bytes(32)
        self._ttl_s = max(60.0, token_ttl_s)
        self._stale_after_s = max(1.0, stale_after_s)
        self._max_events_per_min = max(1, max_events_per_min)
        self._clock = clock or time.time
        self._lock = threading.Lock()
        self._by_jti: dict[str, SessionRecord] = {}
        self._active_by_worker: dict[str, str] = {}
        self._revoked_callbacks: list[Callable[[str, str], None]] = []

    def register_revoke_callback(self, cb: Callable[[str, str], None]) -> None:
        self._revoked_callbacks.append(cb)

    def _sign(self, payload_b64: str) -> str:
        sig = hmac.new(self._secret, payload_b64.encode("ascii"), hashlib.sha256).digest()
        return base64.urlsafe_b64encode(sig).decode("ascii").rstrip("=")

    def issue(
        self,
        worker_id: str,
        device_label: str | None = None,
    ) -> tuple[str, datetime, SessionRecord]:
        now_s = self._clock()
        now_dt = datetime.fromtimestamp(now_s, tz=UTC)
        exp_s = now_s + self._ttl_s
        jti = secrets.token_hex(16)
        payload = {"worker_id": worker_id, "jti": jti, "exp": exp_s}
        payload_b64 = (
            base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode("utf-8"))
            .decode("ascii")
            .rstrip("=")
        )
        token = f"{payload_b64}.{self._sign(payload_b64)}"

        old_jti: str | None = None
        record = SessionRecord(
            worker_id=worker_id,
            jti=jti,
            issued_at_s=now_s,
            expires_at_s=exp_s,
            paired_at=now_dt,
            device_label=device_label,
            last_seen_s=now_s,
            last_seen_dt=now_dt,
        )

        with self._lock:
            old_jti = self._active_by_worker.get(worker_id)
            if old_jti is not None:
                self._by_jti.pop(old_jti, None)
            self._active_by_worker[worker_id] = jti
            self._by_jti[jti] = record

        if old_jti is not None:
            for cb in self._revoked_callbacks:
                cb(worker_id, old_jti)

        return token, datetime.fromtimestamp(exp_s, tz=UTC), record

    def verify(self, token: str) -> SessionRecord | None:
        if "." not in token:
            return None
        payload_b64, sig = token.split(".", 1)
        expected_sig = self._sign(payload_b64)
        if not hmac.compare_digest(sig, expected_sig):
            return None
        padded = payload_b64 + "=" * (-len(payload_b64) % 4)
        try:
            payload = json.loads(base64.urlsafe_b64decode(padded).decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            return None
        jti = payload.get("jti")
        worker_id = payload.get("worker_id")
        exp_s = float(payload.get("exp", 0.0))
        if not isinstance(jti, str) or not isinstance(worker_id, str):
            return None
        if self._clock() > exp_s:
            with self._lock:
                self._by_jti.pop(jti, None)
                if self._active_by_worker.get(worker_id) == jti:
                    del self._active_by_worker[worker_id]
            return None
        with self._lock:
            rec = self._by_jti.get(jti)
            if rec is None or rec.worker_id != worker_id:
                return None
            return rec

    def unpair(self, worker_id: str) -> bool:
        old_jti: str | None = None
        with self._lock:
            old_jti = self._active_by_worker.pop(worker_id, None)
            if old_jti is not None:
                self._by_jti.pop(old_jti, None)
        if old_jti is not None:
            for cb in self._revoked_callbacks:
                cb(worker_id, old_jti)
            return True
        return False

    def touch_heartbeat(self, worker_id: str) -> None:
        now_s = self._clock()
        now_dt = datetime.fromtimestamp(now_s, tz=UTC)
        with self._lock:
            jti = self._active_by_worker.get(worker_id)
            if jti is None:
                return
            rec = self._by_jti.get(jti)
            if rec is not None:
                rec.last_seen_s = now_s
                rec.last_seen_dt = now_dt

    def update_presence(
        self,
        worker_id: str,
        battery_pct: int | None = None,
        charging: bool | None = None,
        motion_state: str | None = None,
    ) -> PhoneInfo | None:
        now_s = self._clock()
        now_dt = datetime.fromtimestamp(now_s, tz=UTC)
        with self._lock:
            jti = self._active_by_worker.get(worker_id)
            if jti is None:
                return None
            rec = self._by_jti.get(jti)
            if rec is None:
                return None
            rec.last_seen_s = now_s
            rec.last_seen_dt = now_dt
            if battery_pct is not None:
                rec.battery_pct = battery_pct
            if charging is not None:
                rec.charging = charging
            if motion_state is not None:
                rec.motion_state = motion_state
            return self._to_phone_info_locked(rec, now_s)

    def _to_phone_info_locked(self, rec: SessionRecord, now_s: float) -> PhoneInfo:
        online = (now_s - rec.last_seen_s) <= self._stale_after_s
        motion = rec.motion_state if rec.motion_state in ("still", "walking", "unknown") else "unknown"
        return PhoneInfo(
            online=online,
            battery_pct=rec.battery_pct,
            charging=rec.charging,
            last_seen=rec.last_seen_dt,
            motion_state=motion,
            paired_at=rec.paired_at,
            device_label=rec.device_label,
        )

    def phone_info_for(self, worker_id: str) -> PhoneInfo | None:
        now_s = self._clock()
        with self._lock:
            jti = self._active_by_worker.get(worker_id)
            if jti is None:
                return None
            rec = self._by_jti.get(jti)
            if rec is None:
                return None
            return self._to_phone_info_locked(rec, now_s)

    def is_online(self, worker_id: str) -> bool:
        info = self.phone_info_for(worker_id)
        return bool(info and info.online)

    def list_sessions(self) -> list[MobileSessionInfo]:
        now_s = self._clock()
        with self._lock:
            items: list[MobileSessionInfo] = []
            for jti in self._active_by_worker.values():
                rec = self._by_jti.get(jti)
                if rec is None:
                    continue
                info = self._to_phone_info_locked(rec, now_s)
                items.append(
                    MobileSessionInfo(
                        worker_id=rec.worker_id,
                        **info.model_dump(),
                    )
                )
            return items

    def active_session_count(self) -> int:
        with self._lock:
            return len(self._active_by_worker)

    def check_rate_limit(self, jti: str) -> bool:
        now_s = self._clock()
        cutoff = now_s - 60.0
        with self._lock:
            rec = self._by_jti.get(jti)
            if rec is None:
                return False
            while rec.event_timestamps and rec.event_timestamps[0] < cutoff:
                rec.event_timestamps.popleft()
            if len(rec.event_timestamps) >= self._max_events_per_min:
                return False
            rec.event_timestamps.append(now_s)
            return True

    def get_duplicate_incident(self, jti: str, client_id: str) -> tuple[bool, int | None]:
        with self._lock:
            rec = self._by_jti.get(jti)
            if rec is None:
                return False, None
            if client_id in rec.seen_client_map:
                return True, rec.seen_client_map[client_id]
            return False, None

    def record_client_id(self, jti: str, client_id: str, incident_id: int | None) -> None:
        with self._lock:
            rec = self._by_jti.get(jti)
            if rec is None:
                return
            if len(rec.seen_client_ids) == rec.seen_client_ids.maxlen:
                oldest = rec.seen_client_ids.popleft()
                rec.seen_client_map.pop(oldest, None)
            rec.seen_client_ids.append(client_id)
            rec.seen_client_map[client_id] = incident_id
