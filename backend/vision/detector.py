from typing import Any, Protocol

import numpy as np

from backend.vision.model_store import ModelStore, _extract_names
from backend.vision.models import RawDetection


class Detector(Protocol):
    def detect(
        self,
        image_bgr: np.ndarray,
        conf: float,
        iou: float,
        imgsz: int | None = None,
        augment: bool = False,
    ) -> list[RawDetection]: ...


def _run_yolo(
    model: Any,
    id_to_role: dict[int, str],
    image_bgr: np.ndarray,
    conf: float,
    iou: float,
    imgsz: int,
    device: str,
    augment: bool,
) -> list[RawDetection]:
    if model is None:
        return []
    names_dict = _extract_names(model)
    results = model.predict(
        source=image_bgr,
        conf=conf,
        iou=iou,
        imgsz=imgsz,
        device=device,
        augment=augment,
        verbose=False,
    )
    if not results:
        return []
    boxes = results[0].boxes
    if boxes is None or len(boxes) == 0:
        return []

    xyxyn = boxes.xyxyn.cpu().tolist()
    confs = boxes.conf.cpu().tolist()
    classes = boxes.cls.cpu().tolist()

    detections: list[RawDetection] = []
    for bbox, score, cls_val in zip(xyxyn, confs, classes, strict=True):
        cls_id = int(cls_val)
        role = id_to_role.get(cls_id, "other")
        label = names_dict.get(cls_id, role)
        clamped_box = [
            max(0.0, min(1.0, float(bbox[0]))),
            max(0.0, min(1.0, float(bbox[1]))),
            max(0.0, min(1.0, float(bbox[2]))),
            max(0.0, min(1.0, float(bbox[3]))),
        ]
        detections.append(
            RawDetection(
                role=role,
                label=label,
                confidence=round(float(score), 4),
                bbox=clamped_box,
            )
        )
    return detections


class PersonDetector:
    def __init__(self, store: ModelStore, config: dict[str, Any]) -> None:
        self._store = store
        self._config = config

    def detect(
        self,
        image_bgr: np.ndarray,
        conf: float,
        iou: float,
        imgsz: int | None = None,
        augment: bool = False,
    ) -> list[RawDetection]:
        vision_cfg = self._config["vision"]
        p_cfg = vision_cfg["pipeline"]["person_detector"]
        eff_imgsz = imgsz if imgsz is not None else int(p_cfg["imgsz"])
        raw = _run_yolo(
            self._store.get_person_model(),
            self._store.get_person_id_to_role(),
            image_bgr,
            conf=conf,
            iou=iou,
            imgsz=eff_imgsz,
            device=str(vision_cfg["device"]),
            augment=augment,
        )
        return [d for d in raw if d.role == "person"]


class PpeDetector:
    def __init__(self, store: ModelStore, config: dict[str, Any]) -> None:
        self._store = store
        self._config = config

    def detect(
        self,
        image_bgr: np.ndarray,
        conf: float,
        iou: float,
        imgsz: int | None = None,
        augment: bool = False,
    ) -> list[RawDetection]:
        vision_cfg = self._config["vision"]
        ppe_cfg = vision_cfg["pipeline"]["ppe_detector"]
        class_conf: dict[str, float] = {
            k: float(v) for k, v in ppe_cfg["class_conf"].items()
        }
        min_thresh = min([conf, *class_conf.values()]) if class_conf else conf
        eff_imgsz = imgsz if imgsz is not None else int(ppe_cfg["imgsz"])
        raw = _run_yolo(
            self._store.get_ppe_model(),
            self._store.get_id_to_role(),
            image_bgr,
            conf=min_thresh,
            iou=iou,
            imgsz=eff_imgsz,
            device=str(vision_cfg["device"]),
            augment=augment,
        )
        filtered: list[RawDetection] = []
        for det in raw:
            if det.role in class_conf:
                req = min(conf, class_conf[det.role])
                if det.confidence < req:
                    continue
            elif det.confidence < conf:
                continue
            filtered.append(det)
        return filtered


class YoloDetector(PpeDetector):
    pass
