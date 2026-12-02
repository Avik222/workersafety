from backend.common.config import load_config
from backend.common.constants import MOVE_MODES, WORKER_EVENT_TYPES, ZONE_TYPES


def test_required_top_level_keys() -> None:
    cfg = load_config()
    expected = {
        "app",
        "paths",
        "api",
        "simulation",
        "environment_defaults",
        "sensor_ranges",
        "site",
        "risk",
        "alerts",
        "scenarios",
        "ml",
        "vision",
        "benchmarks",
        "architecture",
    }
    assert expected.issubset(cfg.keys())


def test_risk_weights_and_levels() -> None:
    cfg = load_config()
    weights = cfg["risk"]["weights"]
    assert sum(weights.values()) == 100

    levels = cfg["risk"]["levels"]
    assert levels["moderate_min"] < levels["high_min"] < levels["critical_min"]


def test_thresholds_and_sensor_ranges() -> None:
    cfg = load_config()
    thresholds = cfg["risk"]["thresholds"]
    for metric, bounds in thresholds.items():
        assert bounds["safe"] < bounds["critical"], metric

    sensor_ranges = cfg["sensor_ranges"]
    assert set(sensor_ranges.keys()) == {
        "gas_ppm",
        "heat_c",
        "noise_db",
        "heart_rate_bpm",
    }


def test_zones_and_workers_unique_and_valid() -> None:
    cfg = load_config()
    zones = cfg["site"]["zones"]
    zone_ids = [z["id"] for z in zones]
    assert len(zone_ids) == len(set(zone_ids))
    for zone in zones:
        assert zone["type"] in ZONE_TYPES

    workers = cfg["site"]["workers"]
    worker_ids = [w["id"] for w in workers]
    assert len(worker_ids) == len(set(worker_ids))


def test_scenarios_reference_valid_entities() -> None:
    cfg = load_config()
    zone_ids = {z["id"] for z in cfg["site"]["zones"]}
    worker_ids = {w["id"] for w in cfg["site"]["workers"]}
    sensor_keys = set(cfg["sensor_ranges"].keys()) | {"helmet_on", "vest_on"}
    env_keys = set(cfg["environment_defaults"].keys())

    for scenario in cfg["scenarios"]:
        for key in scenario.get("environment", {}):
            assert key in env_keys
        for move in scenario.get("moves", []):
            assert move["worker_id"] in worker_ids
            assert move["zone_id"] in zone_ids
            assert move.get("mode", "walk") in MOVE_MODES
        for sensor_update in scenario.get("sensors", []):
            assert sensor_update["worker_id"] in worker_ids
            for key in sensor_update:
                if key != "worker_id":
                    assert key in sensor_keys
        for event in scenario.get("events", []):
            assert event["worker_id"] in worker_ids
            assert event["type"] in WORKER_EVENT_TYPES


def test_vision_class_aliases_has_five_roles() -> None:
    cfg = load_config()
    aliases = cfg["vision"]["class_aliases"]
    assert set(aliases.keys()) == {
        "person",
        "helmet",
        "no_helmet",
        "vest",
        "no_vest",
    }
    assert "pipeline" in cfg["vision"]
    assert "person_detector" in cfg["vision"]["pipeline"]
    assert "ppe_detector" in cfg["vision"]["pipeline"]
    assert "hivis" in cfg["vision"]
    assert "head_check" in cfg["vision"]
