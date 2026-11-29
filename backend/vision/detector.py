from typing import Any, Protocol

import numpy as np

from backend.vision.model_store import ModelStore
from backend.vision.models import RawDetection


class Detector(Protocol):
    def detect(
        self, image_bgr: np.ndarray, conf: float, iou: float
    ) -> list[RawDetection]: ...


class YoloDetector:
    def __init__(self, store: ModelStore, config: dict[str, Any]) -> None:
        self._store = store
        self._config = config

    def detect(
        self, image_bgr: np.ndarray, conf: float, iou: float
    ) -> list[RawDetection]:
        model = self._store.get_model()
        if model is None:
            return []

        vision_cfg = self._config["vision"]
        id_to_role = self._store.get_id_to_role()
        raw_names = getattr(model, "names", {})
        if isinstance(raw_names, list):
            names_dict = {idx: str(name) for idx, name in enumerate(raw_names)}
        else:
            names_dict = {int(k): str(v) for k, v in raw_names.items()}

        results = model.predict(
            source=image_bgr,
            conf=conf,
            iou=iou,
            imgsz=int(vision_cfg["imgsz"]),
            device=str(vision_cfg["device"]),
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
