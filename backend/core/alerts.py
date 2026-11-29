from collections import deque
from datetime import datetime
from typing import Any

from backend.common.constants import RISK_LEVELS
from backend.core.models import Incident, IncidentType, RiskLevel, SiteState, Worker
from backend.db.incidents import IncidentRepository

RISK_RANK = {level: idx for idx, level in enumerate(RISK_LEVELS)}


class AlertEngine:
    def __init__(self, config: dict[str, Any], repository: IncidentRepository) -> None:
        self._config = config
        self._repository = repository
        self._alerts_cfg = config["alerts"]
        self._cooldown_seconds = float(self._alerts_cfg["cooldown_seconds"])
        self._log_levels = set(self._alerts_cfg["log_levels"])
        self._exceedance = self._alerts_cfg["exceedance"]
        self._zone_names = {z["id"]: z["name"] for z in config["site"]["zones"]}
        self._last_fired: dict[tuple[str, str], datetime] = {}
        self.latencies_ms: deque[float] = deque(
            maxlen=int(config["simulation"]["history_ticks"])
        )

    def reset(self) -> None:
        self._last_fired.clear()

    def _can_fire(self, scope: str, incident_type: str, ts: datetime) -> bool:
        key = (scope, incident_type)
        previous = self._last_fired.get(key)
        if previous is not None:
            elapsed = (ts - previous).total_seconds()
            if elapsed < self._cooldown_seconds:
                return False
        self._last_fired[key] = ts
        return True

    def _compute_latency(
        self, command_monotonic: float, now_monotonic: float
    ) -> float | None:
        delta = now_monotonic - command_monotonic
        if 0.0 <= delta <= 5.0:
            ms = round(delta * 1000.0, 2)
            self.latencies_ms.append(ms)
            return ms
        return None

    def _fire(
        self,
        ts: datetime,
        incident_type: IncidentType,
        severity: RiskLevel,
        worker: Worker,
        message: str,
        details: dict[str, Any],
        latency_ms: float | None,
    ) -> Incident | None:
        if not self._can_fire(worker.id, incident_type, ts):
            return None
        return self._repository.insert(
            ts=ts,
            incident_type=incident_type,
            severity=severity,
            source="twin",
            worker_id=worker.id,
            zone_id=worker.zone_id,
            score=worker.risk.score,
            message=message,
            details=details,
            alert_latency_ms=latency_ms,
        )

    def evaluate(
        self,
        previous_snapshot: SiteState,
        current_snapshot: SiteState,
        command_monotonic: float,
        now_monotonic: float,
    ) -> list[Incident]:
        prev_by_id = {w.id: w for w in previous_snapshot.workers}
        ts = current_snapshot.ts
        latency_ms = self._compute_latency(command_monotonic, now_monotonic)
        created: list[Incident] = []

        for curr in current_snapshot.workers:
            prev = prev_by_id.get(curr.id)
            if prev is None:
                continue

            zone_suffix = (
                f" in {self._zone_names[curr.zone_id]}"
                if curr.zone_id in self._zone_names
                else ""
            )

            if curr.risk.level in self._log_levels and (
                prev.risk.level not in self._log_levels
                or RISK_RANK[curr.risk.level] > RISK_RANK[prev.risk.level]
            ):
                inc = self._fire(
                    ts=ts,
                    incident_type="risk_level",
                    severity=curr.risk.level,
                    worker=curr,
                    message=f"{curr.name} reached {curr.risk.level} ({curr.risk.score}){zone_suffix}",
                    details={"previous_level": prev.risk.level, "level": curr.risk.level},
                    latency_ms=latency_ms,
                )
                if inc is not None:
                    created.append(inc)

            if curr.sensors.fall_detected and not prev.sensors.fall_detected:
                inc = self._fire(
                    ts=ts,
                    incident_type="fall",
                    severity=curr.risk.level,
                    worker=curr,
                    message=f"{curr.name} fall detected{zone_suffix}",
                    details={},
                    latency_ms=latency_ms,
                )
                if inc is not None:
                    created.append(inc)

            if curr.sensors.sos_pressed and not prev.sensors.sos_pressed:
                inc = self._fire(
                    ts=ts,
                    incident_type="sos",
                    severity=curr.risk.level,
                    worker=curr,
                    message=f"{curr.name} pressed SOS{zone_suffix}",
                    details={},
                    latency_ms=latency_ms,
                )
                if inc is not None:
                    created.append(inc)

            if curr.zone_id is not None and prev.zone_id != curr.zone_id:
                z_name = self._zone_names.get(curr.zone_id, curr.zone_id)
                inc = self._fire(
                    ts=ts,
                    incident_type="zone_breach",
                    severity=curr.risk.level,
                    worker=curr,
                    message=f"{curr.name} entered {z_name}",
                    details={"zone_id": curr.zone_id},
                    latency_ms=latency_ms,
                )
                if inc is not None:
                    created.append(inc)

            gas_limit = float(self._exceedance["gas_ppm"])
            if curr.sensors.gas_ppm >= gas_limit and prev.sensors.gas_ppm < gas_limit:
                inc = self._fire(
                    ts=ts,
                    incident_type="gas_exceedance",
                    severity=curr.risk.level,
                    worker=curr,
                    message=f"{curr.name} gas exceedance ({curr.sensors.gas_ppm} ppm){zone_suffix}",
                    details={"gas_ppm": curr.sensors.gas_ppm, "threshold": gas_limit},
                    latency_ms=latency_ms,
                )
                if inc is not None:
                    created.append(inc)

            heat_limit = float(self._exceedance["heat_c"])
            if curr.sensors.heat_c >= heat_limit and prev.sensors.heat_c < heat_limit:
                inc = self._fire(
                    ts=ts,
                    incident_type="heat_exceedance",
                    severity=curr.risk.level,
                    worker=curr,
                    message=f"{curr.name} heat exceedance ({curr.sensors.heat_c} °C){zone_suffix}",
                    details={"heat_c": curr.sensors.heat_c, "threshold": heat_limit},
                    latency_ms=latency_ms,
                )
                if inc is not None:
                    created.append(inc)

            noise_limit = float(self._exceedance["noise_db"])
            if curr.sensors.noise_db >= noise_limit and prev.sensors.noise_db < noise_limit:
                inc = self._fire(
                    ts=ts,
                    incident_type="noise_exceedance",
                    severity=curr.risk.level,
                    worker=curr,
                    message=f"{curr.name} noise exceedance ({curr.sensors.noise_db} dB){zone_suffix}",
                    details={"noise_db": curr.sensors.noise_db, "threshold": noise_limit},
                    latency_ms=latency_ms,
                )
                if inc is not None:
                    created.append(inc)

            missing_ppe: list[str] = []
            if not curr.sensors.helmet_on and prev.sensors.helmet_on:
                missing_ppe.append("helmet")
            if not curr.sensors.vest_on and prev.sensors.vest_on:
                missing_ppe.append("vest")
            if missing_ppe:
                inc = self._fire(
                    ts=ts,
                    incident_type="ppe_violation",
                    severity=curr.risk.level,
                    worker=curr,
                    message=f"{curr.name} PPE violation (missing {', '.join(missing_ppe)})",
                    details={"missing": missing_ppe},
                    latency_ms=latency_ms,
                )
                if inc is not None:
                    created.append(inc)

        return created
