import asyncio
import time
from typing import Any

from backend.core.alerts import AlertEngine
from backend.core.bus import MessageBus
from backend.core.models import Incident, MqttMessage, SiteState
from backend.core.simulator import SiteSimulator
from backend.db.incidents import IncidentRepository
from backend.ml.predictor import HazardPredictor
from backend.mobile.alerts import MobileAlertEngine
from backend.mobile.broadcasts import BroadcastStore
from backend.mobile.service import MobileService
from backend.mobile.sessions import SessionStore
from backend.mobile.ws_hub import MobileWsHub
from backend.vision.model_store import ModelStore
from backend.vision.service import VisionService
from backend.vision.video.jobs import VideoJobStore
from backend.vision.video.service import VideoAnalysisService


class SiteRuntime:
    def __init__(self, config: dict[str, Any]) -> None:
        self.config = config
        self.predictor = HazardPredictor.load()
        self.repository = IncidentRepository()
        self.repository.init()
        self.simulator = SiteSimulator(config, predictor=self.predictor)
        self.bus = MessageBus(
            default_queue_size=int(config["simulation"]["mqtt_log_size"])
        )
        self.alerts = AlertEngine(config, self.repository)
        self._last_evaluated_snapshot = self.simulator.snapshot()
        self.vision_store = ModelStore(config)
        self.vision_service = VisionService(
            config=config,
            model_store=self.vision_store,
            repository=self.repository,
            bus=self.bus,
        )
        job_cfg = config["video"]["job"]
        self.video_job_store = VideoJobStore(
            max_concurrent=int(job_cfg["max_concurrent"]),
            ttl_s=float(job_cfg["ttl_s"]),
        )
        self.video_service = VideoAnalysisService(
            vision_service=self.vision_service,
            job_store=self.video_job_store,
            config=config,
        )
        mob_cfg = config["mobile"]
        self.mobile_ws_hub = MobileWsHub()
        self.mobile_sessions = SessionStore(
            token_ttl_s=float(mob_cfg["token_ttl_s"]),
            stale_after_s=float(mob_cfg["stale_after_s"]),
            max_events_per_min=int(mob_cfg["max_events_per_min"]),
        )
        self.mobile_sessions.register_revoke_callback(self.mobile_ws_hub.revoke_session)
        self.mobile_broadcasts = BroadcastStore()
        self.mobile_alerts = MobileAlertEngine(config)
        self.mobile_service = MobileService(
            config=config,
            simulator=self.simulator,
            repository=self.repository,
            bus=self.bus,
            vision_service=self.vision_service,
            session_store=self.mobile_sessions,
            broadcast_store=self.mobile_broadcasts,
            alert_engine=self.mobile_alerts,
            ws_hub=self.mobile_ws_hub,
        )

    def reset_site(self) -> SiteState:
        state = self.simulator.reset()
        self.alerts.reset()
        self._last_evaluated_snapshot = state
        return state

    def step(self, dt: float | None = None) -> SiteState:
        prev = self._last_evaluated_snapshot
        curr = self.simulator.tick(dt)
        now_mono = time.monotonic()
        new_incidents = self.alerts.evaluate(
            prev,
            curr,
            self.simulator.last_command_monotonic,
            now_mono,
        )
        self._last_evaluated_snapshot = curr

        self.bus.publish({"type": "state", "data": curr.model_dump(mode="json")})

        for msg in self.simulator.drain_messages():
            self.bus.publish({"type": "mqtt", "data": msg.model_dump(mode="json")})

        site_id = self.config["simulation"]["site_id"]
        for inc in new_incidents:
            alert_mqtt = MqttMessage(
                topic=f"site/{site_id}/alerts",
                qos=0,
                ts=inc.ts,
                payload=inc.model_dump(mode="json"),
            )
            self.bus.publish({"type": "mqtt", "data": alert_mqtt.model_dump(mode="json")})
            self.bus.publish({"type": "incident", "data": inc.model_dump(mode="json")})

        self.mobile_service.on_step_snapshot(prev, curr)
        return curr

    def publish_incident_update(self, incident: Incident) -> None:
        self.bus.publish({"type": "incident", "data": incident.model_dump(mode="json")})
        if incident.acknowledged:
            self.mobile_service.on_incident_acknowledged(incident)

    async def run_loop(self) -> None:
        interval = 1.0 / float(self.config["simulation"]["tick_hz"])
        while True:
            self.step()
            await asyncio.sleep(interval)
