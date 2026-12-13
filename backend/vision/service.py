import time
from collections import deque
from datetime import UTC, datetime
from typing import Any

import cv2
import numpy as np

from backend.core.bus import MessageBus
from backend.core.models import MqttMessage
from backend.db.incidents import IncidentRepository
from backend.vision.association import associate_detections
from backend.vision.detector import Detector, PersonDetector, PpeDetector
from backend.vision.fusion import fuse_persons
from backend.vision.model_store import ModelStore
from backend.vision.models import (
    RawDetection,
    ScanDetection,
    ScanResult,
    ScanTimings,
    ScanZoneInput,
)
from backend.vision.scoring import build_scan_assessment


class UnsupportedImageError(Exception):
    pass


class VisionModelUnavailableError(Exception):
    pass


def decode_image_bgr(image_bytes: bytes) -> np.ndarray | None:
    if not image_bytes:
        return None
    buf = np.frombuffer(image_bytes, dtype=np.uint8)
    image = cv2.imdecode(buf, cv2.IMREAD_COLOR)
    if image is None or image.size == 0:
        return None
    return image


def resize_for_inference(image_bgr: np.ndarray, max_side: int) -> np.ndarray:
    h, w = image_bgr.shape[:2]
    longer = max(h, w)
    if longer <= max_side or longer <= 0:
        return image_bgr
    scale = max_side / float(longer)
    new_w = max(1, round(w * scale))
    new_h = max(1, round(h * scale))
    return cv2.resize(image_bgr, (new_w, new_h), interpolation=cv2.INTER_AREA)


def _call_detector(
    det: Detector,
    image_bgr: np.ndarray,
    conf: float,
    iou: float,
    imgsz: int | None,
    augment: bool,
) -> list[RawDetection]:
    try:
        return det.detect(image_bgr, conf=conf, iou=iou, imgsz=imgsz, augment=augment)
    except TypeError:
        return det.detect(image_bgr, conf=conf, iou=iou)


class VisionService:
    def __init__(
        self,
        config: dict[str, Any],
        model_store: ModelStore,
        repository: IncidentRepository,
        bus: MessageBus,
        detector: Detector | None = None,
        person_detector: Detector | None = None,
        ppe_detector: Detector | None = None,
    ) -> None:
        self.config = config
        self.model_store = model_store
        self.repository = repository
        self.bus = bus
        self._legacy_detector = detector
        self._custom_person_detector = person_detector
        self._custom_ppe_detector = ppe_detector
        self._default_person_detector = PersonDetector(model_store, config)
        self._default_ppe_detector = PpeDetector(model_store, config)
        self.inference_latencies_ms: deque[float] = deque(
            maxlen=int(config["simulation"]["history_ticks"])
        )

    def _has_custom_detectors(self) -> bool:
        return (
            self._legacy_detector is not None
            or self._custom_person_detector is not None
            or self._custom_ppe_detector is not None
        )

    def _ensure_model_ready(self) -> None:
        if self._has_custom_detectors():
            return
        status = self.model_store.status()
        if status.state in ("not_loaded", "unavailable"):
            status = self.model_store.load()
        if status.state == "unavailable":
            raise VisionModelUnavailableError(
                status.message
                or "Vision model unavailable. Run POST /api/v1/vision/warmup."
            )

    def _log_vision_incidents(
        self,
        violations: list[dict[str, Any]],
        persons_by_id: dict[int, Any],
        zones_by_id: dict[str, ScanZoneInput],
    ) -> int:
        max_incidents = int(self.config["vision"]["max_incidents_per_scan"])
        site_id = self.config["simulation"]["site_id"]
        logged = 0
        for violation in violations:
            if logged >= max_incidents:
                break
            v_type = str(violation["type"])
            person_id = int(violation["person_id"])
            person = persons_by_id[person_id]
            zone_id = str(violation["zone_id"]) if "zone_id" in violation else None
            if v_type == "in_danger_zone":
                inc_type = "zone_breach"
                zone_name = (
                    zones_by_id[zone_id].name if zone_id in zones_by_id else zone_id
                )
                message = (
                    f"Vision person #{person_id} entered danger zone {zone_name}"
                )
            else:
                inc_type = "ppe_violation"
                message = f"Vision person #{person_id} PPE violation: {v_type}"

            inserted = self.repository.insert(
                ts=datetime.now(UTC),
                incident_type=inc_type,
                severity=person.risk.level,
                source="vision",
                message=message,
                worker_id=None,
                zone_id=zone_id,
                score=person.risk.score,
                details={
                    "person_id": person_id,
                    "violation": v_type,
                    "evidence": violation.get("evidence"),
                    "confidence": float(violation["confidence"]),
                },
                acknowledged=False,
                alert_latency_ms=None,
            )
            alert_mqtt = MqttMessage(
                topic=f"site/{site_id}/alerts",
                qos=0,
                ts=inserted.ts,
                payload=inserted.model_dump(mode="json"),
            )
            self.bus.publish(
                {"type": "mqtt", "data": alert_mqtt.model_dump(mode="json")}
            )
            self.bus.publish(
                {"type": "incident", "data": inserted.model_dump(mode="json")}
            )
            logged += 1
        return logged

    def scan(
        self,
        image_bytes: bytes,
        zones: list[ScanZoneInput],
        conf: float | None = None,
        log_incidents: bool = False,
    ) -> ScanResult:
        self._ensure_model_ready()

        image_bgr = decode_image_bgr(image_bytes)
        if image_bgr is None:
            raise UnsupportedImageError("Image file could not be decoded")

        return self.scan_bgr(image_bgr, zones, conf=conf, log_incidents=log_incidents)

    def scan_bgr(
        self,
        image_bgr: np.ndarray,
        zones: list[ScanZoneInput],
        conf: float | None = None,
        log_incidents: bool = False,
    ) -> ScanResult:
        self._ensure_model_ready()

        orig_h, orig_w = image_bgr.shape[:2]
        vision_cfg = self.config["vision"]
        pipeline_cfg = vision_cfg["pipeline"]
        effective_conf = (
            float(vision_cfg["conf_default"]) if conf is None else float(conf)
        )
        iou = float(vision_cfg["iou_threshold"])
        max_side = int(vision_cfg["max_image_side"])
        augment = bool(pipeline_cfg.get("augment", False))
        merge_iou = float(pipeline_cfg.get("person_merge_iou", 0.45))

        resized = resize_for_inference(image_bgr, max_side)

        if self._legacy_detector is not None:
            t0 = time.perf_counter()
            raw_all = _call_detector(
                self._legacy_detector,
                resized,
                conf=effective_conf,
                iou=iou,
                imgsz=None,
                augment=augment,
            )
            person_ms = round((time.perf_counter() - t0) * 1000.0, 2)
            ppe_ms = 0.0
            fused_persons = [d for d in raw_all if d.role == "person"]
            ppe_dets = [d for d in raw_all if d.role != "person"]
        else:
            p_det = self._custom_person_detector or self._default_person_detector
            ppe_det = self._custom_ppe_detector or self._default_ppe_detector
            p_conf = (
                float(pipeline_cfg["person_detector"]["conf"])
                if conf is None
                else effective_conf
            )
            p_imgsz = int(pipeline_cfg["person_detector"]["imgsz"])
            ppe_imgsz = int(pipeline_cfg["ppe_detector"]["imgsz"])

            t_p0 = time.perf_counter()
            person_dets = _call_detector(
                p_det, resized, conf=p_conf, iou=iou, imgsz=p_imgsz, augment=augment
            )
            person_ms = round((time.perf_counter() - t_p0) * 1000.0, 2)

            t_ppe0 = time.perf_counter()
            ppe_all = _call_detector(
                ppe_det,
                resized,
                conf=effective_conf,
                iou=iou,
                imgsz=ppe_imgsz,
                augment=augment,
            )
            ppe_ms = round((time.perf_counter() - t_ppe0) * 1000.0, 2)

            fused_persons = fuse_persons(person_dets, ppe_all, merge_iou)
            ppe_dets = [d for d in ppe_all if d.role != "person"]

            sp_cfg = pipeline_cfg.get("second_pass", {})
            if (
                bool(sp_cfg.get("enabled", False))
                and fused_persons
                and any(
                    (p.bbox[3] - p.bbox[1])
                    < float(sp_cfg["max_person_height_fraction"])
                    for p in fused_persons
                )
            ):
                sp_imgsz = int(sp_cfg["imgsz"])
                t_sp0 = time.perf_counter()
                sp_persons = _call_detector(
                    p_det,
                    resized,
                    conf=p_conf,
                    iou=iou,
                    imgsz=sp_imgsz,
                    augment=augment,
                )
                person_ms = round(
                    person_ms + (time.perf_counter() - t_sp0) * 1000.0, 2
                )
                t_sp1 = time.perf_counter()
                sp_ppe = _call_detector(
                    ppe_det,
                    resized,
                    conf=effective_conf,
                    iou=iou,
                    imgsz=sp_imgsz,
                    augment=augment,
                )
                ppe_ms = round(ppe_ms + (time.perf_counter() - t_sp1) * 1000.0, 2)
                fused_persons = fuse_persons(
                    fused_persons + sp_persons, sp_ppe, merge_iou
                )
                if len(sp_ppe) > len(ppe_all):
                    ppe_dets = [d for d in sp_ppe if d.role != "person"]

        t_post0 = time.perf_counter()
        raw_detections = [*fused_persons, *ppe_dets]

        status = self.model_store.status()
        available_roles = set(status.classes.keys())
        if self._has_custom_detectors() and not available_roles:
            available_roles = {d.role for d in raw_detections if d.role != "other"}
            if status.state == "not_loaded":
                ppe_capable = any(
                    r in available_roles
                    for r in ("helmet", "no_helmet", "vest", "no_vest")
                )
            else:
                ppe_capable = status.ppe_capable
        else:
            ppe_capable = status.ppe_capable

        persons_assoc, assigned_pids = associate_detections(
            raw_detections,
            available_roles,
            ppe_capable,
            vision_cfg["association"],
            image_bgr=resized,
            hivis_cfg=vision_cfg.get("hivis"),
            head_check_cfg=vision_cfg.get("head_check"),
            inferred_confidence_factor=float(
                pipeline_cfg.get("inferred_confidence_factor", 0.65)
            ),
        )

        scan_detections = [
            ScanDetection(
                id=idx,
                role=det.role,
                label=det.label,
                confidence=det.confidence,
                bbox=det.bbox,
                person_id=assigned_pids[idx],
            )
            for idx, det in enumerate(raw_detections)
        ]

        scan_persons, zone_results, violations, scene = build_scan_assessment(
            persons_assoc, zones, self.config
        )

        logged_count = 0
        if log_incidents and violations:
            persons_by_id = {p.id: p for p in scan_persons}
            zones_by_id = {z.id: z for z in zones}
            logged_count = self._log_vision_incidents(
                violations, persons_by_id, zones_by_id
            )

        post_ms = round((time.perf_counter() - t_post0) * 1000.0, 2)
        total_ms = round(person_ms + ppe_ms + post_ms, 2)
        self.inference_latencies_ms.append(total_ms)

        return ScanResult(
            image={"width": int(orig_w), "height": int(orig_h)},
            model={
                "repo_id": status.repo_id,
                "is_fallback": status.is_fallback,
                "ppe_capable": ppe_capable,
            },
            conf=effective_conf,
            inference_ms=total_ms,
            timings=ScanTimings(
                person_ms=person_ms, ppe_ms=ppe_ms, post_ms=post_ms
            ),
            detections=scan_detections,
            persons=scan_persons,
            zones=zone_results,
            violations=violations,
            scene=scene,
            logged_incidents=logged_count,
        )
