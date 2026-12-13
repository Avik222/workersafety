import threading
import time
import uuid
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Any

from backend.core.models import RiskLevel, SiteState
from backend.mobile.models import MobileAlert


class MobileAlertEngine:
    def __init__(
        self,
        config: dict[str, Any],
        clock: Callable[[], float] | None = None,
    ) -> None:
        self._config = config
        self._clock = clock or time.monotonic
        self._cooldown_s = float(config["alerts"]["cooldown_seconds"])
        self._log_levels = set(config["alerts"]["log_levels"])
        self._require_ack_levels = set(config["mobile"]["alerts"]["require_ack_levels"])
        self._low_pct = int(config["mobile"]["battery"]["low_pct"])
        self._critical_pct = int(config["mobile"]["battery"]["critical_pct"])
        self._lock = threading.Lock()
        self._last_fired: dict[tuple[str, str], float] = {}
        self._alerts_by_worker: dict[str, list[MobileAlert]] = {}

    def _can_fire_locked(self, worker_id: str, key: str) -> bool:
        now = self._clock()
        last = self._last_fired.get((worker_id, key))
        if last is not None and (now - last) < self._cooldown_s:
            return False
        self._last_fired[(worker_id, key)] = now
        return True

    def _add_alert_locked(self, worker_id: str, alert: MobileAlert) -> None:
        items = self._alerts_by_worker.setdefault(worker_id, [])
        items.insert(0, alert)
        if len(items) > 50:
            del items[50:]

    def evaluate_snapshot(
        self,
        prev_state: SiteState,
        curr_state: SiteState,
    ) -> list[tuple[str, MobileAlert]]:
        prev_workers = {w.id: w for w in prev_state.workers}
        zones_by_id = {z.id: z for z in curr_state.zones}
        emitted: list[tuple[str, MobileAlert]] = []

        with self._lock:
            for curr_w in curr_state.workers:
                prev_w = prev_workers.get(curr_w.id)
                if (
                    curr_w.zone_id is not None
                    and (prev_w is None or prev_w.zone_id != curr_w.zone_id)
                    and self._can_fire_locked(curr_w.id, f"zone:{curr_w.zone_id}")
                ):
                    zone = zones_by_id.get(curr_w.zone_id)
                    zone_name = zone.name if zone else curr_w.zone_id
                    severity: RiskLevel = (
                        curr_w.risk.level if curr_w.risk.level in ("HIGH", "CRITICAL") else "MODERATE"
                    )
                    alert = MobileAlert(
                        id=uuid.uuid4().hex[:12],
                        ts=datetime.now(UTC),
                        kind="zone_warning",
                        severity=severity,
                        message=f"Entered danger zone: {zone_name}",
                        requires_ack=severity in self._require_ack_levels,
                    )
                    self._add_alert_locked(curr_w.id, alert)
                    emitted.append((curr_w.id, alert))

                if (
                    curr_w.risk.level in self._log_levels
                    and (prev_w is None or prev_w.risk.level != curr_w.risk.level)
                    and self._can_fire_locked(curr_w.id, f"risk:{curr_w.risk.level}")
                ):
                    sev: RiskLevel = curr_w.risk.level
                    alert = MobileAlert(
                        id=uuid.uuid4().hex[:12],
                        ts=datetime.now(UTC),
                        kind="risk_level",
                        severity=sev,
                        message=f"Risk level reached {sev} (score {curr_w.risk.score})",
                        requires_ack=sev in self._require_ack_levels,
                    )
                    self._add_alert_locked(curr_w.id, alert)
                    emitted.append((curr_w.id, alert))

        return emitted

    def check_battery(self, worker_id: str, battery_pct: int) -> MobileAlert | None:
        with self._lock:
            if battery_pct <= self._critical_pct:
                if not self._can_fire_locked(worker_id, "battery_critical"):
                    return None
                sev: RiskLevel = "CRITICAL"
                alert = MobileAlert(
                    id=uuid.uuid4().hex[:12],
                    ts=datetime.now(UTC),
                    kind="device",
                    severity=sev,
                    message=f"Phone battery critical ({battery_pct}%)",
                    requires_ack=sev in self._require_ack_levels,
                )
                self._add_alert_locked(worker_id, alert)
                return alert

            if battery_pct <= self._low_pct:
                if not self._can_fire_locked(worker_id, "battery_low"):
                    return None
                sev_low: RiskLevel = "MODERATE"
                alert = MobileAlert(
                    id=uuid.uuid4().hex[:12],
                    ts=datetime.now(UTC),
                    kind="device",
                    severity=sev_low,
                    message=f"Phone battery low ({battery_pct}%)",
                    requires_ack=sev_low in self._require_ack_levels,
                )
                self._add_alert_locked(worker_id, alert)
                return alert
        return None

    def create_help_acknowledged(self, worker_id: str, incident_type: str) -> MobileAlert:
        alert = MobileAlert(
            id=uuid.uuid4().hex[:12],
            ts=datetime.now(UTC),
            kind="help_acknowledged",
            severity="MODERATE",
            message=f"Supervisor acknowledged your {incident_type} alert. Help is on the way.",
            requires_ack=False,
        )
        with self._lock:
            self._add_alert_locked(worker_id, alert)
        return alert

    def ack_alert(self, worker_id: str, alert_id: str) -> bool:
        with self._lock:
            for item in self._alerts_by_worker.get(worker_id, []):
                if item.id == alert_id:
                    item.acknowledged = True
                    return True
        return False

    def active_for_worker(self, worker_id: str) -> list[MobileAlert]:
        with self._lock:
            return [a for a in self._alerts_by_worker.get(worker_id, []) if not a.acknowledged]
