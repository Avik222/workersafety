import math

from backend.common.config import load_config
from backend.core.models import Environment, Sensors
from backend.core.risk import (
    ShiftTracker,
    component_points,
    level_for,
    worker_risk,
    zone_risk,
)


def _safe_sensors(**overrides) -> Sensors:
    base = {
        "heart_rate_bpm": 78,
        "gas_ppm": 4.0,
        "heat_c": 31.0,
        "noise_db": 68.0,
        "fall_detected": False,
        "sos_pressed": False,
        "helmet_on": True,
        "vest_on": True,
    }
    base.update(overrides)
    return Sensors(**base)


def test_component_points_safe_mid_critical() -> None:
    assert component_points(5.0, 10.0, 100.0, 25.0) == 0.0
    assert component_points(10.0, 10.0, 100.0, 25.0) == 0.0
    assert math.isclose(component_points(55.0, 10.0, 100.0, 25.0), 12.5)
    assert component_points(100.0, 10.0, 100.0, 25.0) == 25.0
    assert component_points(150.0, 10.0, 100.0, 25.0) == 25.0


def test_level_boundaries() -> None:
    cfg = load_config()
    levels = cfg["risk"]["levels"]
    mod = int(levels["moderate_min"])
    high = int(levels["high_min"])
    crit = int(levels["critical_min"])

    assert level_for(mod - 1, cfg) == "LOW"
    assert level_for(mod, cfg) == "MODERATE"
    assert level_for(high - 1, cfg) == "MODERATE"
    assert level_for(high, cfg) == "HIGH"
    assert level_for(crit - 1, cfg) == "HIGH"
    assert level_for(crit, cfg) == "CRITICAL"


def test_worker_risk_components_ppe_zone_floors_and_clamp() -> None:
    cfg = load_config()
    zone = cfg["site"]["zones"][0]

    low_res = worker_risk(_safe_sensors(), None, cfg)
    assert low_res.score == 0
    assert low_res.level == "LOW"

    no_helmet = worker_risk(_safe_sensors(helmet_on=False), None, cfg)
    assert no_helmet.components["ppe"] == 6.0
    assert no_helmet.score == 6

    no_vest = worker_risk(_safe_sensors(vest_on=False), None, cfg)
    assert no_vest.components["ppe"] == 4.0
    assert no_vest.score == 4

    in_zone = worker_risk(_safe_sensors(), zone, cfg)
    assert in_zone.components["zone_breach"] == 25.0
    assert in_zone.score == 25

    fall_res = worker_risk(_safe_sensors(fall_detected=True), None, cfg)
    assert fall_res.score == cfg["risk"]["event_floors"]["fall"]
    assert fall_res.level == "CRITICAL"

    sos_res = worker_risk(_safe_sensors(sos_pressed=True), None, cfg)
    assert sos_res.score == cfg["risk"]["event_floors"]["sos"]
    assert sos_res.level == "CRITICAL"

    maxed = worker_risk(
        _safe_sensors(
            gas_ppm=200.0,
            heat_c=55.0,
            noise_db=130.0,
            heart_rate_bpm=200,
            helmet_on=False,
            vest_on=False,
        ),
        zone,
        cfg,
    )
    assert maxed.score == 100
    assert maxed.level == "CRITICAL"


def test_zone_risk_with_and_without_occupants() -> None:
    cfg = load_config()
    zone = cfg["site"]["zones"][0]
    safe_env = Environment(gas_ppm=4.0, heat_c=31.0, noise_db=68.0)

    empty = zone_risk(zone, safe_env, [], cfg)
    assert empty.score == zone["base_risk"]
    assert empty.level == "LOW"

    occupied = zone_risk(zone, safe_env, [40, 80], cfg)
    expected = round(zone["base_risk"] + cfg["risk"]["zone"]["occupant_weight"] * 80)
    assert occupied.score == expected


def test_shift_tracker_rolling_window() -> None:
    tracker = ShiftTracker(window_ticks=3)
    assert tracker.mean() == 0.0
    assert tracker.record(10) == 10.0
    assert tracker.record(20) == 15.0
    assert tracker.record(30) == 20.0
    assert tracker.record(40) == 30.0
    tracker.reset()
    assert tracker.mean() == 0.0
