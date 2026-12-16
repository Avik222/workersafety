import uuid
from collections import deque
from datetime import UTC, datetime
from typing import Any

from backend.api.errors import AppError
from backend.core.bus import MessageBus
from backend.core.models import Incident, MqttMessage, SiteState, Worker
from backend.core.simulator import SiteSimulator
from backend.db.incidents import IncidentRepository
from backend.mobile.alerts import MobileAlertEngine
from backend.mobile.broadcasts import BroadcastStore
from backend.mobile.models import (
    Broadcast,
    BroadcastCreateRequest,
    MobileEventRequest,
    MobileEventResponse,
    MobileMeResponse,
    MobilePpeScanResponse,
    MobileTelemetryRequest,
    MobileWorkerListItem,
    PairRequest,
    PairResponse,
    PairWorkerInfo,
)
from backend.mobile.pairing import PairingManager
from backend.mobile.sessions import SessionStore
from backend.mobile.ws_hub import MobileWsHub
from backend.vision.service import VisionService


class MobileService:
    def __init__(
        self,
        config: dict[str, Any],
        simulator: SiteSimulator,
        repository: IncidentRepository,
        bus: MessageBus,
        vision_service: VisionService,
        session_store: SessionStore,
        broadcast_store: BroadcastStore,
        alert_engine: MobileAlertEngine,
        ws_hub: MobileWsHub,
    ) -> None:
        self.config = config
        self.simulator = simulator
        self.repository = repository
        self.bus = bus
        self.vision_service = vision_service
        self.session_store = session_store
        self.broadcast_store = broadcast_store
        self.alert_engine = alert_engine
        self.ws_hub = ws_hub
        mobile_cfg = config.get("mobile", {})
        self.pairing_manager = PairingManager(
            ttl_s=int(mobile_cfg.get("pairing_token_ttl_s", 300)),
            max_attempts=int(mobile_cfg.get("pairing_max_attempts", 5)),
            window_s=int(mobile_cfg.get("pairing_window_s", 60)),
        )
        self._recent_alerts: deque[tuple[str, dict[str, Any]]] = deque(
            maxlen=int(mobile_cfg.get("missed_alerts_max", 20))
        )

    def _find_worker(self, worker_id: str) -> Worker:
        state = self.simulator.snapshot()
        for w in state.workers:
            if w.id == worker_id:
                return w
        raise AppError(
            "not_found",
            f"Worker {worker_id} not found",
            status=404,
            details={"worker_id": worker_id},
        )

    def _publish_incident(self, inc: Incident) -> None:
        site_id = self.config["simulation"]["site_id"]
        alert_mqtt = MqttMessage(
            topic=f"site/{site_id}/alerts",
            qos=0,
            ts=inc.ts,
            payload=inc.model_dump(mode="json"),
        )
        self.bus.publish({"type": "mqtt", "data": alert_mqtt.model_dump(mode="json")})
        self.bus.publish({"type": "incident", "data": inc.model_dump(mode="json")})

    def record_alert(self, worker_id: str, alert_data: dict[str, Any]) -> None:
        self._recent_alerts.append((worker_id, alert_data))

    def get_missed_alerts(self, worker_id: str, since_id: str | None) -> list[dict[str, Any]]:
        if not since_id:
            return []
        missed: list[dict[str, Any]] = []
        found = False
        for w_id, alert in self._recent_alerts:
            if w_id != worker_id:
                continue
            if found:
                missed.append(alert)
            elif alert.get("id") == since_id:
                found = True
        return missed

    def list_workers(self) -> list[MobileWorkerListItem]:
        state = self.simulator.snapshot()
        return [
            MobileWorkerListItem(
                id=w.id,
                name=w.name,
                phone_online=self.session_store.is_online(w.id),
            )
            for w in state.workers
        ]

    def pair(self, req: PairRequest) -> PairResponse:
        if not self.pairing_manager.check_rate_limit():
            raise AppError(
                "rate_limited",
                "Too many pairing attempts. Please wait and try again.",
                status=429,
                details={},
            )
        worker = self._find_worker(req.worker_id)
        if not self.pairing_manager.consume(
            pair_token=req.pair_token,
            code=req.code,
            worker_id=worker.id,
        ):
            raise AppError(
                "unauthorized",
                "Invalid or expired pairing token or code",
                status=401,
                details={"worker_id": req.worker_id},
            )
        token, expires_at, _ = self.session_store.issue(
            worker_id=worker.id,
            device_label=req.device.label,
        )
        return PairResponse(
            token=token,
            expires_at=expires_at,
            worker=PairWorkerInfo(id=worker.id, name=worker.name),
        )

    def unpair(self, worker_id: str) -> bool:
        return self.session_store.unpair(worker_id)

    def get_me(self, worker_id: str) -> MobileMeResponse:
        worker = self._find_worker(worker_id)
        phone = self.session_store.phone_info_for(worker_id)
        if phone is None:
            raise AppError(
                "unauthorized",
                "Session ended, please pair again",
                status=401,
                details={},
            )
        worker_with_phone = worker.model_copy(update={"phone": phone})
        return MobileMeResponse(
            worker=worker_with_phone,
            phone=phone,
            active_alerts=self.alert_engine.active_for_worker(worker_id),
            pending_broadcasts=self.broadcast_store.pending_for_worker(worker_id),
        )

    def ingest_telemetry(self, worker_id: str, req: MobileTelemetryRequest) -> None:
        self._find_worker(worker_id)
        hr_range = self.config["sensor_ranges"]["heart_rate_bpm"]
        if req.heart_rate_bpm is not None:
            min_hr = float(hr_range["min"])
            max_hr = float(hr_range["max"])
            if not (min_hr <= req.heart_rate_bpm <= max_hr):
                raise AppError(
                    "validation_error",
                    f"heart_rate_bpm must be between {min_hr} and {max_hr}",
                    status=422,
                    details={"field": "heart_rate_bpm", "min": min_hr, "max": max_hr},
                )
        if req.battery_pct is not None and not (0 <= req.battery_pct <= 100):
            raise AppError(
                "validation_error",
                "battery_pct must be between 0 and 100",
                status=422,
                details={"field": "battery_pct"},
            )

        partial: dict[str, Any] = {}
        if req.helmet_on is not None:
            partial["helmet_on"] = req.helmet_on
        if req.vest_on is not None:
            partial["vest_on"] = req.vest_on
        if req.heart_rate_bpm is not None:
            partial["heart_rate_bpm"] = req.heart_rate_bpm
        if partial:
            self.simulator.set_sensors(worker_id, partial)

        self.session_store.update_presence(
            worker_id,
            battery_pct=req.battery_pct,
            charging=req.charging,
            motion_state=req.motion.state,
        )

        if req.battery_pct is not None:
            bat_alert = self.alert_engine.check_battery(worker_id, req.battery_pct)
            if bat_alert is not None:
                self.ws_hub.send_to_worker(
                    worker_id,
                    {"type": "alert", "data": bat_alert.model_dump(mode="json")},
                )

    def ingest_event(
        self,
        worker_id: str,
        jti: str,
        req: MobileEventRequest,
    ) -> MobileEventResponse:
        if not self.session_store.check_rate_limit(jti):
            raise AppError(
                "rate_limited",
                "Too many mobile events per minute",
                status=429,
                details={},
            )

        is_dup, prev_inc_id = self.session_store.get_duplicate_incident(jti, req.client_id)
        if is_dup:
            return MobileEventResponse(accepted=True, duplicate=True, incident_id=prev_inc_id)

        worker = self._find_worker(worker_id)
        incident_id: int | None = None

        if req.type == "fall_confirmed":
            confirmed_by = str(req.payload.get("confirmed_by", "timeout"))
            self.simulator.trigger_event(worker_id, "fall", True)
            updated = self._find_worker(worker_id)
            inc = self.repository.insert(
                ts=req.ts,
                incident_type="fall",
                severity=updated.risk.level,
                source="mobile",
                message=f"{worker.name}: fall confirmed ({confirmed_by})",
                worker_id=worker_id,
                zone_id=updated.zone_id,
                score=updated.risk.score,
                details={"device": "phone", "confirmed_by": confirmed_by},
                acknowledged=False,
                alert_latency_ms=None,
            )
            self._publish_incident(inc)
            incident_id = inc.id

        elif req.type == "fall_cancelled":
            self.simulator.trigger_event(worker_id, "fall", False)

        elif req.type == "sos":
            self.simulator.trigger_event(worker_id, "sos", True)
            updated = self._find_worker(worker_id)
            inc = self.repository.insert(
                ts=req.ts,
                incident_type="sos",
                severity="CRITICAL",
                source="mobile",
                message=f"{worker.name}: SOS pressed on phone",
                worker_id=worker_id,
                zone_id=updated.zone_id,
                score=updated.risk.score,
                details={"device": "phone"},
                acknowledged=False,
                alert_latency_ms=None,
            )
            self._publish_incident(inc)
            incident_id = inc.id

        elif req.type == "sos_cancelled":
            self.simulator.trigger_event(worker_id, "sos", False)

        elif req.type == "hazard_report":
            hazard_type = str(req.payload.get("hazard_type", ""))
            valid_types = {h["id"] for h in self.config["mobile"]["hazard_types"]}
            if hazard_type not in valid_types:
                raise AppError(
                    "validation_error",
                    f"Unknown hazard_type: {hazard_type}",
                    status=422,
                    details={"field": "hazard_type", "allowed": sorted(valid_types)},
                )
            note = req.payload.get("note")
            photo_ref = req.payload.get("photo_ref")
            inc = self.repository.insert(
                ts=req.ts,
                incident_type="hazard_report",
                severity="MODERATE",
                source="mobile",
                message=f"{worker.name} reported hazard: {hazard_type}",
                worker_id=worker_id,
                zone_id=worker.zone_id,
                score=worker.risk.score,
                details={
                    "device": "phone",
                    "hazard_type": hazard_type,
                    "note": note,
                    "photo_ref": photo_ref,
                },
                acknowledged=False,
                alert_latency_ms=None,
            )
            self._publish_incident(inc)
            incident_id = inc.id

        elif req.type == "ppe_check":
            helmet = str(req.payload.get("helmet", "unknown"))
            vest = str(req.payload.get("vest", "unknown"))
            source = str(req.payload.get("source", "self_report"))
            helmet_on = None if helmet == "unknown" else (helmet == "worn")
            vest_on = None if vest == "unknown" else (vest == "worn")
            partial_ppe: dict[str, Any] = {}
            if helmet_on is not None:
                partial_ppe["helmet_on"] = helmet_on
            if vest_on is not None:
                partial_ppe["vest_on"] = vest_on
            if partial_ppe:
                self.simulator.set_sensors(worker_id, partial_ppe)
            if helmet == "missing" or vest == "missing":
                updated = self._find_worker(worker_id)
                missing_items = [
                    name
                    for name, st in (("helmet", helmet), ("vest", vest))
                    if st == "missing"
                ]
                inc = self.repository.insert(
                    ts=req.ts,
                    incident_type="ppe_violation",
                    severity=updated.risk.level,
                    source="mobile",
                    message=f"{worker.name} phone PPE check failed: missing {', '.join(missing_items)}",
                    worker_id=worker_id,
                    zone_id=updated.zone_id,
                    score=updated.risk.score,
                    details={
                        "device": "phone",
                        "helmet": helmet,
                        "vest": vest,
                        "source": source,
                    },
                    acknowledged=False,
                    alert_latency_ms=None,
                )
                self._publish_incident(inc)
                incident_id = inc.id

        elif req.type == "position":
            x = float(req.payload.get("x", worker.position.x))
            z = float(req.payload.get("z", worker.position.z))
            mode = str(req.payload.get("mode", "teleport"))
            self.simulator.move_worker(worker_id, x, z, mode)

        elif req.type == "ack_alert":
            alert_id = str(req.payload.get("alert_id", ""))
            self.alert_engine.ack_alert(worker_id, alert_id)

        elif req.type == "ack_broadcast":
            broadcast_id = str(req.payload.get("broadcast_id", ""))
            self.broadcast_store.acknowledge(broadcast_id, worker_id)

        self.session_store.record_client_id(jti, req.client_id, incident_id)
        return MobileEventResponse(
            accepted=True,
            duplicate=False,
            incident_id=incident_id,
        )

    def ppe_scan(
        self,
        worker_id: str,
        jti: str,
        image_bytes: bytes,
        conf: float | None,
    ) -> MobilePpeScanResponse:
        scan_res = self.vision_service.scan(
            image_bytes=image_bytes,
            zones=[],
            conf=conf,
            log_incidents=False,
        )
        if not scan_res.persons:
            trimmed = scan_res
            helmet = "unknown"
            vest = "unknown"
        else:
            largest = max(
                scan_res.persons,
                key=lambda p: (p.bbox[2] - p.bbox[0]) * (p.bbox[3] - p.bbox[1]),
            )
            trimmed = scan_res.model_copy(update={"persons": [largest]})
            helmet = largest.helmet
            vest = largest.vest

        ppe_cfg = self.config["mobile"]["ppe_check"]
        req_helmet = bool(ppe_cfg["require_helmet"])
        req_vest = bool(ppe_cfg["require_vest"])
        helmet_ok = (not req_helmet) or (helmet == "worn")
        vest_ok = (not req_vest) or (vest == "worn")
        passed = helmet_ok and vest_ok

        if not scan_res.persons:
            message = "No person detected in selfie. Try better lighting."
        elif passed:
            message = "PPE check passed: helmet and vest verified."
        else:
            issues: list[str] = []
            if req_helmet and helmet != "worn":
                issues.append(f"helmet {helmet}")
            if req_vest and vest != "worn":
                issues.append(f"vest {vest}")
            message = f"PPE check failed: {', '.join(issues)}."

        self.ingest_event(
            worker_id=worker_id,
            jti=jti,
            req=MobileEventRequest(
                client_id=uuid.uuid4().hex,
                ts=datetime.now(UTC),
                type="ppe_check",
                payload={"helmet": helmet, "vest": vest, "source": "vision"},
            ),
        )

        return MobilePpeScanResponse(
            scan=trimmed,
            helmet=helmet,
            vest=vest,
            passed=passed,
            message=message,
        )

    def create_broadcast(self, req: BroadcastCreateRequest) -> Broadcast:
        broadcast = self.broadcast_store.create(
            message=req.message,
            severity=req.severity,
            target=req.target,
            requires_ack=req.requires_ack,
        )
        target_set = None if req.target == "all" else set(req.target)
        self.ws_hub.send_to_all(
            {"type": "broadcast", "data": broadcast.model_dump(mode="json")},
            target_workers=target_set,
        )
        return broadcast

    def on_step_snapshot(self, prev_state: SiteState, curr_state: SiteState) -> None:
        emitted = self.alert_engine.evaluate_snapshot(prev_state, curr_state)
        for worker_id, alert in emitted:
            self.ws_hub.send_to_worker(
                worker_id,
                {"type": "alert", "data": alert.model_dump(mode="json")},
            )
        for w in curr_state.workers:
            if self.session_store.is_online(w.id):
                phone = self.session_store.phone_info_for(w.id)
                w_out = w.model_copy(update={"phone": phone})
                self.ws_hub.send_to_worker(
                    w.id,
                    {"type": "state", "data": {"worker": w_out.model_dump(mode="json")}},
                )

    def on_incident_acknowledged(self, incident: Incident) -> None:
        if incident.type in ("sos", "fall") and incident.worker_id:
            alert = self.alert_engine.create_help_acknowledged(
                incident.worker_id,
                incident.type,
            )
            self.ws_hub.send_to_worker(
                incident.worker_id,
                {"type": "alert", "data": alert.model_dump(mode="json")},
            )
