from collections import deque
from collections.abc import Sequence
from typing import Any

from backend.core.models import (
    Environment,
    RiskBreakdown,
    RiskLevel,
    Sensors,
    ZoneRisk,
)


def component_points(
    value: float, safe: float, critical: float, weight: float
) -> float:
    if value <= safe:
        return 0.0
    if value >= critical:
        return float(weight)
    return float(weight) * (value - safe) / (critical - safe)


def level_for(score: int, config: dict[str, Any]) -> RiskLevel:
    levels = config["risk"]["levels"]
    if score >= int(levels["critical_min"]):
        return "CRITICAL"
    if score >= int(levels["high_min"]):
        return "HIGH"
    if score >= int(levels["moderate_min"]):
        return "MODERATE"
    return "LOW"


def worker_risk(
    effective_sensors: Sensors,
    zone: dict[str, Any] | None,
    config: dict[str, Any],
) -> RiskBreakdown:
    risk_cfg = config["risk"]
    weights = risk_cfg["weights"]
    thresholds = risk_cfg["thresholds"]

    gas = component_points(
        effective_sensors.gas_ppm,
        thresholds["gas_ppm"]["safe"],
        thresholds["gas_ppm"]["critical"],
        weights["gas"],
    )
    heat = component_points(
        effective_sensors.heat_c,
        thresholds["heat_c"]["safe"],
        thresholds["heat_c"]["critical"],
        weights["heat"],
    )
    noise = component_points(
        effective_sensors.noise_db,
        thresholds["noise_db"]["safe"],
        thresholds["noise_db"]["critical"],
        weights["noise"],
    )
    heart_rate = component_points(
        effective_sensors.heart_rate_bpm,
        thresholds["heart_rate_bpm"]["safe"],
        thresholds["heart_rate_bpm"]["critical"],
        weights["heart_rate"],
    )
    zone_breach = (
        float(weights["zone_breach"]) * float(zone["breach_severity"])
        if zone is not None
        else 0.0
    )

    ppe_share = risk_cfg["ppe_missing_share"]
    missing = 0.0
    if not effective_sensors.helmet_on:
        missing += float(ppe_share["helmet"])
    if not effective_sensors.vest_on:
        missing += float(ppe_share["vest"])
    ppe = float(weights["ppe"]) * missing

    components = {
        "gas": round(gas, 4),
        "heat": round(heat, 4),
        "noise": round(noise, 4),
        "heart_rate": round(heart_rate, 4),
        "zone_breach": round(zone_breach, 4),
        "ppe": round(ppe, 4),
    }

    total = gas + heat + noise + heart_rate + zone_breach + ppe
    score = round(min(max(total, 0.0), 100.0))

    floors = risk_cfg["event_floors"]
    if effective_sensors.fall_detected:
        score = max(score, int(floors["fall"]))
    if effective_sensors.sos_pressed:
        score = max(score, int(floors["sos"]))

    return RiskBreakdown(
        score=score,
        level=level_for(score, config),
        components=components,
        ml_probability=None,
    )


def zone_risk(
    zone: dict[str, Any],
    zone_environment: Environment,
    occupant_scores: Sequence[int],
    config: dict[str, Any],
) -> ZoneRisk:
    risk_cfg = config["risk"]
    weights = risk_cfg["weights"]
    thresholds = risk_cfg["thresholds"]
    zone_cfg = risk_cfg["zone"]

    env_points = (
        component_points(
            zone_environment.gas_ppm,
            thresholds["gas_ppm"]["safe"],
            thresholds["gas_ppm"]["critical"],
            weights["gas"],
        )
        + component_points(
            zone_environment.heat_c,
            thresholds["heat_c"]["safe"],
            thresholds["heat_c"]["critical"],
            weights["heat"],
        )
        + component_points(
            zone_environment.noise_db,
            thresholds["noise_db"]["safe"],
            thresholds["noise_db"]["critical"],
            weights["noise"],
        )
    )
    max_occupant = max(occupant_scores) if occupant_scores else 0
    raw = (
        float(zone["base_risk"])
        + env_points * float(zone_cfg["env_weight"])
        + float(zone_cfg["occupant_weight"]) * float(max_occupant)
    )
    score = round(min(max(raw, 0.0), 100.0))
    return ZoneRisk(score=score, level=level_for(score, config))


class ShiftTracker:
    def __init__(self, window_ticks: int) -> None:
        self._scores: deque[int] = deque(maxlen=window_ticks)

    def record(self, score: int) -> float:
        self._scores.append(score)
        return self.mean()

    def mean(self) -> float:
        if not self._scores:
            return 0.0
        return sum(self._scores) / len(self._scores)

    def reset(self) -> None:
        self._scores.clear()
