import random
import time
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any

from backend.common.constants import MOVE_MODES, WORKER_EVENT_TYPES
from backend.core.geometry import clamp_to_bounds, move_towards, point_in_circle
from backend.core.models import (
    Environment,
    IncidentType,
    MqttMessage,
    Position,
    Sensors,
    SiteState,
    SiteSummary,
    Worker,
    ZoneState,
    format_utc_z,
)
from backend.core.risk import ShiftTracker, level_for, worker_risk, zone_risk
from backend.ml.predictor import HazardPredictor, NullPredictor


@dataclass
class _WorkerInternal:
    id: str
    name: str
    position: Position
    target: Position | None
    heart_rate_bpm: int
    helmet_on: bool
    vest_on: bool
    fall_detected: bool
    sos_pressed: bool


class SiteSimulator:
    def __init__(
        self,
        config: dict[str, Any],
        predictor: HazardPredictor | NullPredictor | None = None,
        clock: Callable[[], datetime] | None = None,
    ) -> None:
        self._config = config
        self._predictor = predictor if predictor is not None else NullPredictor()
        self._clock = clock if clock is not None else lambda: datetime.now(UTC)
        self._sim_cfg = config["simulation"]
        self._zones_cfg = config["site"]["zones"]
        self._bounds = config["site"]["bounds"]
        self._ranges = config["sensor_ranges"]
        self._history: deque[dict[str, Any]] = deque(
            maxlen=int(self._sim_cfg["history_ticks"])
        )
        self._shift_tracker = ShiftTracker(
            int(config["risk"]["site"]["shift_window_ticks"])
        )
        self._risk_scoring_ms: deque[float] = deque(
            maxlen=int(self._sim_cfg["history_ticks"])
        )
        self._pending_messages: list[MqttMessage] = []
        self._rng = random.Random(int(config["app"]["seed"]))
        self._tick = 0
        self._scenario: str | None = None
        self._environment: dict[str, float] = {}
        self._workers: dict[str, _WorkerInternal] = {}
        self._worker_order: list[str] = []
        self._latest_state: SiteState | None = None
        self.last_command_monotonic = time.monotonic()
        self.reset()

    def reset(self) -> SiteState:
        self._rng = random.Random(int(self._config["app"]["seed"]))
        self._tick = 0
        self._scenario = None
        defaults = self._config["environment_defaults"]
        self._environment = {
            "gas_ppm": float(defaults["gas_ppm"]),
            "heat_c": float(defaults["heat_c"]),
            "noise_db": float(defaults["noise_db"]),
        }
        self._workers = {}
        self._worker_order = []
        rest_hr = int(self._sim_cfg["heart_rate_rest_bpm"])
        for w_cfg in self._config["site"]["workers"]:
            wid = str(w_cfg["id"])
            self._worker_order.append(wid)
            self._workers[wid] = _WorkerInternal(
                id=wid,
                name=str(w_cfg["name"]),
                position=Position(x=float(w_cfg["start"][0]), z=float(w_cfg["start"][1])),
                target=None,
                heart_rate_bpm=rest_hr,
                helmet_on=bool(w_cfg["helmet_on"]),
                vest_on=bool(w_cfg["vest_on"]),
                fall_detected=False,
                sos_pressed=False,
            )
        self._history.clear()
        self._shift_tracker.reset()
        self._risk_scoring_ms.clear()
        self._pending_messages.clear()
        self.last_command_monotonic = time.monotonic()
        return self._recompute(record_history=False, emit_mqtt=False)

    def _validate_range(self, metric: str, value: float) -> float:
        if metric not in self._ranges:
            raise ValueError(f"Unknown sensor metric: {metric}")
        bounds = self._ranges[metric]
        low = float(bounds["min"])
        high = float(bounds["max"])
        if value < low or value > high:
            raise ValueError(f"{metric} must be between {low} and {high}, got {value}")
        return float(value)

    def _clamp_metric(self, metric: str, value: float) -> float:
        bounds = self._ranges[metric]
        return min(max(value, float(bounds["min"])), float(bounds["max"]))

    def _get_worker(self, worker_id: str) -> _WorkerInternal:
        if worker_id not in self._workers:
            raise KeyError(f"Unknown worker: {worker_id}")
        return self._workers[worker_id]

    def set_environment(self, partial: dict[str, float]) -> SiteState:
        for key, value in partial.items():
            if key not in self._environment:
                raise ValueError(f"Unknown environment metric: {key}")
            self._validate_range(key, float(value))
        for key, value in partial.items():
            self._environment[key] = float(value)
        self.last_command_monotonic = time.monotonic()
        return self._recompute(record_history=False, emit_mqtt=False)

    def set_sensors(self, worker_id: str, partial: dict[str, Any]) -> Worker:
        worker = self._get_worker(worker_id)
        if "heart_rate_bpm" in partial and partial["heart_rate_bpm"] is not None:
            hr = self._validate_range("heart_rate_bpm", float(partial["heart_rate_bpm"]))
            worker.heart_rate_bpm = round(hr)
        if "helmet_on" in partial and partial["helmet_on"] is not None:
            worker.helmet_on = bool(partial["helmet_on"])
        if "vest_on" in partial and partial["vest_on"] is not None:
            worker.vest_on = bool(partial["vest_on"])
        self.last_command_monotonic = time.monotonic()
        state = self._recompute(record_history=False, emit_mqtt=False)
        return next(w for w in state.workers if w.id == worker_id)

    def move_worker(
        self, worker_id: str, x: float, z: float, mode: str = "walk"
    ) -> Worker:
        if mode not in MOVE_MODES:
            raise ValueError(f"Invalid move mode: {mode}")
        worker = self._get_worker(worker_id)
        if not worker.fall_detected:
            clamped = clamp_to_bounds(Position(x=float(x), z=float(z)), self._bounds)
            if mode == "teleport":
                worker.position = clamped
                worker.target = None
            else:
                worker.target = clamped
        self.last_command_monotonic = time.monotonic()
        state = self._recompute(record_history=False, emit_mqtt=False)
        return next(w for w in state.workers if w.id == worker_id)

    def trigger_event(self, worker_id: str, event_type: str, active: bool) -> Worker:
        if event_type not in WORKER_EVENT_TYPES:
            raise ValueError(f"Invalid event type: {event_type}")
        worker = self._get_worker(worker_id)
        if event_type == "fall":
            worker.fall_detected = bool(active)
            if worker.fall_detected:
                worker.target = None
        else:
            worker.sos_pressed = bool(active)
        self.last_command_monotonic = time.monotonic()
        state = self._recompute(record_history=False, emit_mqtt=False)
        return next(w for w in state.workers if w.id == worker_id)

    def apply_scenario(self, name: str) -> SiteState:
        scenario = next(
            (s for s in self._config["scenarios"] if s["name"] == name), None
        )
        if scenario is None:
            raise KeyError(f"Unknown scenario: {name}")
        if scenario.get("reset", False):
            self.reset()
        self._scenario = name

        if "environment" in scenario:
            self.set_environment(scenario["environment"])

        for sensor_update in scenario.get("sensors", []):
            wid = str(sensor_update["worker_id"])
            fields = {k: v for k, v in sensor_update.items() if k != "worker_id"}
            self.set_sensors(wid, fields)

        zone_lookup = {z["id"]: z for z in self._zones_cfg}
        for move in scenario.get("moves", []):
            wid = str(move["worker_id"])
            mode = str(move.get("mode", "walk"))
            if "zone_id" in move:
                zone = zone_lookup[move["zone_id"]]
                tx, tz = float(zone["center"][0]), float(zone["center"][1])
            else:
                tx, tz = float(move["x"]), float(move["z"])
            self.move_worker(wid, tx, tz, mode=mode)

        for event in scenario.get("events", []):
            self.trigger_event(
                str(event["worker_id"]),
                str(event["type"]),
                bool(event["active"]),
            )

        self.last_command_monotonic = time.monotonic()
        return self._recompute(record_history=False, emit_mqtt=False)

    def tick(self, dt: float | None = None) -> SiteState:
        step_dt = (
            1.0 / float(self._sim_cfg["tick_hz"]) if dt is None else float(dt)
        )
        max_step = float(self._sim_cfg["walk_speed_mps"]) * step_dt
        tolerance = float(self._sim_cfg["arrive_tolerance_m"])

        for wid in self._worker_order:
            worker = self._workers[wid]
            if not worker.fall_detected and worker.target is not None:
                new_pos, arrived = move_towards(
                    worker.position, worker.target, max_step, tolerance
                )
                worker.position = new_pos
                if arrived:
                    worker.target = None

        self._tick += 1
        every = int(self._sim_cfg["telemetry_every_ticks"])
        emit_mqtt = every > 0 and (self._tick % every == 0)
        return self._recompute(record_history=True, emit_mqtt=emit_mqtt)

    def snapshot(self) -> SiteState:
        assert self._latest_state is not None
        return self._latest_state

    def drain_messages(self) -> list[MqttMessage]:
        items = list(self._pending_messages)
        self._pending_messages.clear()
        return items

    def history(self) -> list[dict[str, Any]]:
        return list(self._history)

    def risk_timings_ms(self) -> list[float]:
        return list(self._risk_scoring_ms)

    def _find_containing_zone(self, pos: Position) -> dict[str, Any] | None:
        for z_cfg in self._zones_cfg:
            cx, cz = float(z_cfg["center"][0]), float(z_cfg["center"][1])
            if point_in_circle(pos.x, pos.z, cx, cz, float(z_cfg["radius"])):
                return z_cfg
        return None

    def _jitter(self, metric: str) -> float:
        if not self._sim_cfg.get("jitter_enabled", False):
            return 0.0
        amp = float(self._sim_cfg["jitter"][metric])
        return self._rng.uniform(-amp, amp)

    def _effective_sensors(
        self, worker: _WorkerInternal, zone: dict[str, Any] | None
    ) -> Sensors:
        gain = (
            zone["exposure_gain"]
            if zone is not None
            else {"gas_ppm": 1.0, "heat_c": 1.0, "noise_db": 1.0}
        )
        gas = self._clamp_metric(
            "gas_ppm",
            self._environment["gas_ppm"] * float(gain["gas_ppm"])
            + self._jitter("gas_ppm"),
        )
        heat = self._clamp_metric(
            "heat_c",
            self._environment["heat_c"] * float(gain["heat_c"])
            + self._jitter("heat_c"),
        )
        noise = self._clamp_metric(
            "noise_db",
            self._environment["noise_db"] * float(gain["noise_db"])
            + self._jitter("noise_db"),
        )
        hr = round(
                self._clamp_metric(
                    "heart_rate_bpm",
                    float(worker.heart_rate_bpm) + self._jitter("heart_rate_bpm"),
                )
            )
        return Sensors(
            heart_rate_bpm=hr,
            gas_ppm=round(gas, 2),
            heat_c=round(heat, 2),
            noise_db=round(noise, 2),
            fall_detected=worker.fall_detected,
            sos_pressed=worker.sos_pressed,
            helmet_on=worker.helmet_on,
            vest_on=worker.vest_on,
        )

    def _active_alerts(
        self,
        sensors: Sensors,
        zone_id: str | None,
        risk_level: str,
    ) -> list[IncidentType]:
        alerts_cfg = self._config["alerts"]
        exceedance = alerts_cfg["exceedance"]
        active: list[IncidentType] = []
        if risk_level in alerts_cfg["log_levels"]:
            active.append("risk_level")
        if sensors.fall_detected:
            active.append("fall")
        if sensors.sos_pressed:
            active.append("sos")
        if zone_id is not None:
            active.append("zone_breach")
        if sensors.gas_ppm >= float(exceedance["gas_ppm"]):
            active.append("gas_exceedance")
        if sensors.heat_c >= float(exceedance["heat_c"]):
            active.append("heat_exceedance")
        if sensors.noise_db >= float(exceedance["noise_db"]):
            active.append("noise_exceedance")
        if not sensors.helmet_on or not sensors.vest_on:
            active.append("ppe_violation")
        return active

    def _recompute(self, record_history: bool, emit_mqtt: bool) -> SiteState:
        now = self._clock()
        t_start = time.perf_counter()

        workers_out: list[Worker] = []
        zone_occupants: dict[str, list[str]] = {z["id"]: [] for z in self._zones_cfg}
        zone_occupant_scores: dict[str, list[int]] = {
            z["id"]: [] for z in self._zones_cfg
        }

        for wid in self._worker_order:
            w_int = self._workers[wid]
            zone_cfg = self._find_containing_zone(w_int.position)
            zone_id = str(zone_cfg["id"]) if zone_cfg is not None else None
            eff = self._effective_sensors(w_int, zone_cfg)
            risk = worker_risk(eff, zone_cfg, self._config)
            ml_prob = self._predictor.probability(eff, zone_cfg is not None)
            risk.ml_probability = ml_prob
            alerts = self._active_alerts(eff, zone_id, risk.level)

            if zone_id is not None:
                zone_occupants[zone_id].append(wid)
                zone_occupant_scores[zone_id].append(risk.score)

            workers_out.append(
                Worker(
                    id=w_int.id,
                    name=w_int.name,
                    position=w_int.position,
                    target=w_int.target,
                    zone_id=zone_id,
                    sensors=eff,
                    risk=risk,
                    active_alerts=alerts,
                )
            )

        zones_out: list[ZoneState] = []
        for z_cfg in self._zones_cfg:
            zid = str(z_cfg["id"])
            gain = z_cfg["exposure_gain"]
            z_env = Environment(
                gas_ppm=round(
                    self._clamp_metric(
                        "gas_ppm",
                        self._environment["gas_ppm"] * float(gain["gas_ppm"]),
                    ),
                    2,
                ),
                heat_c=round(
                    self._clamp_metric(
                        "heat_c",
                        self._environment["heat_c"] * float(gain["heat_c"]),
                    ),
                    2,
                ),
                noise_db=round(
                    self._clamp_metric(
                        "noise_db",
                        self._environment["noise_db"] * float(gain["noise_db"]),
                    ),
                    2,
                ),
            )
            z_risk = zone_risk(z_cfg, z_env, zone_occupant_scores[zid], self._config)
            zones_out.append(
                ZoneState(
                    id=zid,
                    name=str(z_cfg["name"]),
                    type=z_cfg["type"],
                    center=Position(
                        x=float(z_cfg["center"][0]), z=float(z_cfg["center"][1])
                    ),
                    radius=float(z_cfg["radius"]),
                    risk=z_risk,
                    occupants=zone_occupants[zid],
                    environment=z_env,
                )
            )

        elapsed_ms = (time.perf_counter() - t_start) * 1000.0
        self._risk_scoring_ms.append(round(elapsed_ms, 4))

        peak_score = max((w.risk.score for w in workers_out), default=0)
        if record_history:
            shift_score = round(self._shift_tracker.record(peak_score), 2)
        else:
            shift_score = (
                round(self._shift_tracker.mean(), 2)
                if self._tick > 0
                else float(peak_score)
            )

        at_risk = sum(
            1 for w in workers_out if w.risk.level in ("HIGH", "CRITICAL")
        )
        site_summary = SiteSummary(
            peak_worker_score=peak_score,
            shift_score=shift_score,
            level=level_for(peak_score, self._config),
            workers_at_risk=at_risk,
        )

        env_model = Environment(
            gas_ppm=self._environment["gas_ppm"],
            heat_c=self._environment["heat_c"],
            noise_db=self._environment["noise_db"],
        )

        state = SiteState(
            ts=now,
            tick=self._tick,
            scenario=self._scenario,
            environment=env_model,
            workers=workers_out,
            zones=zones_out,
            site=site_summary,
        )
        self._latest_state = state

        if record_history:
            self._history.append(
                {
                    "tick": self._tick,
                    "ts": format_utc_z(now),
                    "site_peak": peak_score,
                    "shift_score": shift_score,
                    "zones": {z.id: z.risk.score for z in zones_out},
                    "worker_scores": {w.id: w.risk.score for w in workers_out},
                }
            )

        if emit_mqtt:
            site_id = self._sim_cfg["site_id"]
            for w in workers_out:
                self._pending_messages.append(
                    MqttMessage(
                        topic=f"site/{site_id}/worker/{w.id}/telemetry",
                        qos=0,
                        ts=now,
                        payload={
                            "position": w.position.model_dump(mode="json"),
                            "sensors": w.sensors.model_dump(mode="json"),
                        },
                    )
                )
                self._pending_messages.append(
                    MqttMessage(
                        topic=f"site/{site_id}/worker/{w.id}/risk",
                        qos=0,
                        ts=now,
                        payload={
                            "score": w.risk.score,
                            "level": w.risk.level,
                            "zone_id": w.zone_id,
                        },
                    )
                )
            for z in zones_out:
                self._pending_messages.append(
                    MqttMessage(
                        topic=f"site/{site_id}/zone/{z.id}/telemetry",
                        qos=0,
                        ts=now,
                        payload={
                            "environment": z.environment.model_dump(mode="json"),
                            "risk": z.risk.model_dump(mode="json"),
                        },
                    )
                )

        return state
