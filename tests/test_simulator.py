import copy
import math
from datetime import UTC, datetime

import pytest

from backend.common.config import load_config
from backend.core.models import SiteState
from backend.core.simulator import SiteSimulator


def _fixed_clock() -> datetime:
    return datetime(2026, 11, 29, 9, 30, 0, tzinfo=UTC)


def _no_jitter_config():
    cfg = copy.deepcopy(load_config())
    cfg["simulation"]["jitter_enabled"] = False
    return cfg


def test_default_snapshot_all_low_and_validates() -> None:
    cfg = _no_jitter_config()
    sim = SiteSimulator(cfg, clock=_fixed_clock)
    snap = sim.snapshot()
    assert all(w.risk.level == "LOW" for w in snap.workers)
    dumped = snap.model_dump(mode="json")
    assert dumped["ts"].endswith("Z")
    revalidated = SiteState.model_validate(dumped)
    assert len(revalidated.workers) == len(cfg["site"]["workers"])


def test_walking_reaches_target_in_expected_ticks() -> None:
    cfg = _no_jitter_config()
    sim = SiteSimulator(cfg, clock=_fixed_clock)
    start = next(w.position for w in sim.snapshot().workers if w.id == "042")
    target_x = start.x + 3.0
    target_z = start.z
    sim.move_worker("042", target_x, target_z, mode="walk")

    tick_hz = cfg["simulation"]["tick_hz"]
    speed = cfg["simulation"]["walk_speed_mps"]
    expected_ticks = math.ceil((3.0 / speed) * tick_hz)

    for _ in range(expected_ticks - 1):
        snap = sim.tick()
        w = next(item for item in snap.workers if item.id == "042")
        assert w.target is not None

    snap = sim.tick()
    w = next(item for item in snap.workers if item.id == "042")
    assert w.target is None
    assert math.isclose(w.position.x, target_x, abs_tol=1e-6)
    assert math.isclose(w.position.z, target_z, abs_tol=1e-6)


def test_teleport_into_zone_pit_updates_risk_and_occupants() -> None:
    cfg = _no_jitter_config()
    sim = SiteSimulator(cfg, clock=_fixed_clock)
    pit = next(z for z in cfg["site"]["zones"] if z["id"] == "zone_pit")
    w = sim.move_worker("018", pit["center"][0], pit["center"][1], mode="teleport")
    assert w.zone_id == "zone_pit"
    assert w.risk.components["zone_breach"] == (
        cfg["risk"]["weights"]["zone_breach"] * pit["breach_severity"]
    )
    zone_state = next(z for z in sim.snapshot().zones if z.id == "zone_pit")
    assert "018" in zone_state.occupants


def test_scenarios_and_reset() -> None:
    cfg = _no_jitter_config()
    sim = SiteSimulator(cfg, clock=_fixed_clock)

    gas_state = sim.apply_scenario("gas_leak")
    w042 = next(w for w in gas_state.workers if w.id == "042")
    assert w042.risk.score == 63
    assert w042.risk.level == "HIGH"
    assert gas_state.scenario == "gas_leak"

    heat_state = sim.apply_scenario("heat_wave")
    w018_heat = next(w for w in heat_state.workers if w.id == "018")
    assert w018_heat.risk.score == 65
    assert w018_heat.risk.level == "HIGH"

    crane_state = sim.apply_scenario("crane_breach")
    w027 = next(w for w in crane_state.workers if w.id == "027")
    assert w027.risk.score == 36
    assert w027.risk.level == "MODERATE"

    fall_state = sim.apply_scenario("worker_fall")
    w033 = next(w for w in fall_state.workers if w.id == "033")
    assert w033.risk.score >= cfg["risk"]["event_floors"]["fall"]
    before_pos = w033.position
    sim.move_worker("033", 0.0, 0.0, mode="walk")
    after_tick = sim.tick()
    w033_after = next(w for w in after_tick.workers if w.id == "033")
    assert w033_after.position == before_pos
    assert w033_after.target is None

    sos_state = sim.apply_scenario("sos_press")
    w018 = next(w for w in sos_state.workers if w.id == "018")
    assert w018.risk.score >= cfg["risk"]["event_floors"]["sos"]

    reset_state = sim.reset()
    assert reset_state.scenario is None
    assert reset_state.tick == 0
    assert all(w.risk.level == "LOW" for w in reset_state.workers)


def test_invalid_environment_raises() -> None:
    cfg = _no_jitter_config()
    sim = SiteSimulator(cfg, clock=_fixed_clock)
    with pytest.raises(ValueError):
        sim.set_environment({"gas_ppm": 999.0})
    with pytest.raises(ValueError):
        sim.set_environment({"unknown": 10.0})


def test_seeded_jitter_determinism() -> None:
    cfg = copy.deepcopy(load_config())
    cfg["simulation"]["jitter_enabled"] = True
    sim_a = SiteSimulator(cfg, clock=_fixed_clock)
    sim_b = SiteSimulator(cfg, clock=_fixed_clock)
    for _ in range(5):
        snap_a = sim_a.tick().model_dump(mode="json")
        snap_b = sim_b.tick().model_dump(mode="json")
        assert snap_a == snap_b


def test_drain_messages_cadence_and_history_cap() -> None:
    cfg = _no_jitter_config()
    cfg["simulation"]["history_ticks"] = 5
    every = cfg["simulation"]["telemetry_every_ticks"]
    site_id = cfg["simulation"]["site_id"]

    sim = SiteSimulator(cfg, clock=_fixed_clock)
    for _ in range(every - 1):
        sim.tick()
        assert sim.drain_messages() == []

    sim.tick()
    msgs = sim.drain_messages()
    expected_count = len(cfg["site"]["workers"]) * 2 + len(cfg["site"]["zones"])
    assert len(msgs) == expected_count
    topics = {m.topic for m in msgs}
    assert f"site/{site_id}/worker/042/telemetry" in topics
    assert f"site/{site_id}/worker/042/risk" in topics
    assert f"site/{site_id}/zone/zone_pit/telemetry" in topics
    assert sim.drain_messages() == []

    for _ in range(10):
        sim.tick()
    assert len(sim.history()) == 5
