import copy
from datetime import UTC, datetime, timedelta
from pathlib import Path

from backend.common.config import load_config
from backend.core.alerts import AlertEngine
from backend.core.models import SiteState
from backend.core.simulator import SiteSimulator
from backend.db.incidents import IncidentRepository


def _setup(tmp_path: Path):
    cfg = copy.deepcopy(load_config())
    cfg["simulation"]["jitter_enabled"] = False
    repo = IncidentRepository(tmp_path / "incidents.db")
    repo.init()
    engine = AlertEngine(cfg, repo)
    now = [datetime(2026, 11, 29, 10, 0, 0, tzinfo=UTC)]
    sim = SiteSimulator(cfg, clock=lambda: now[0])
    return cfg, repo, engine, sim, now


def test_all_triggers_and_latency(tmp_path: Path) -> None:
    cfg, _repo, engine, sim, now = _setup(tmp_path)
    prev = sim.snapshot()

    sim.apply_scenario("worker_fall")
    now[0] += timedelta(seconds=1)
    curr = sim.snapshot()
    incidents = engine.evaluate(prev, curr, command_monotonic=10.0, now_monotonic=10.05)
    types = {i.type for i in incidents}
    assert {"risk_level", "fall", "zone_breach"}.issubset(types)
    assert all(i.alert_latency_ms == 50.0 for i in incidents)
    fall_inc = next(i for i in incidents if i.type == "fall")
    assert fall_inc.severity == "CRITICAL"

    prev = curr
    sim.trigger_event("018", "sos", True)
    now[0] += timedelta(seconds=1)
    curr = sim.snapshot()
    sos_incs = engine.evaluate(prev, curr, command_monotonic=1.0, now_monotonic=10.0)
    assert any(i.type == "sos" and i.alert_latency_ms is None for i in sos_incs)

    prev = curr
    sim.set_sensors("027", {"helmet_on": False})
    now[0] += timedelta(seconds=1)
    curr = sim.snapshot()
    ppe_incs = engine.evaluate(prev, curr, command_monotonic=10.0, now_monotonic=10.01)
    assert any(i.type == "ppe_violation" for i in ppe_incs)

    prev = curr
    exc = cfg["alerts"]["exceedance"]
    sim.set_environment(
        {
            "gas_ppm": float(exc["gas_ppm"]),
            "heat_c": float(exc["heat_c"]),
            "noise_db": float(exc["noise_db"]),
        }
    )
    now[0] += timedelta(seconds=1)
    curr = sim.snapshot()
    env_incs = engine.evaluate(prev, curr, command_monotonic=10.0, now_monotonic=10.02)
    env_types = {i.type for i in env_incs}
    assert {"gas_exceedance", "heat_exceedance", "noise_exceedance"}.issubset(env_types)


def test_cooldown_prevents_duplicate_and_fires_after(tmp_path: Path) -> None:
    cfg, _repo, engine, sim, now = _setup(tmp_path)
    cooldown = float(cfg["alerts"]["cooldown_seconds"])

    prev: SiteState = sim.snapshot()
    sim.trigger_event("042", "sos", True)
    now[0] += timedelta(seconds=1)
    curr = sim.snapshot()
    first = engine.evaluate(prev, curr, command_monotonic=1.0, now_monotonic=1.01)
    assert any(i.type == "sos" for i in first)

    sim.trigger_event("042", "sos", False)
    prev = sim.snapshot()
    sim.trigger_event("042", "sos", True)
    now[0] += timedelta(seconds=cooldown - 1)
    curr = sim.snapshot()
    suppressed = engine.evaluate(prev, curr, command_monotonic=2.0, now_monotonic=2.01)
    assert not any(i.type == "sos" for i in suppressed)

    sim.trigger_event("042", "sos", False)
    prev = sim.snapshot()
    sim.trigger_event("042", "sos", True)
    now[0] += timedelta(seconds=cooldown + 1)
    curr = sim.snapshot()
    again = engine.evaluate(prev, curr, command_monotonic=3.0, now_monotonic=3.01)
    assert any(i.type == "sos" for i in again)
