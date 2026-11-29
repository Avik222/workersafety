import argparse
import json
from pathlib import Path

import cv2
import numpy as np

from backend.common.config import load_config
from backend.core.bus import MessageBus
from backend.db.incidents import IncidentRepository
from backend.vision.model_store import ModelStore
from backend.vision.models import ScanZoneInput
from backend.vision.service import VisionService


def _parse_zone_arg(raw: str, idx: int) -> ScanZoneInput:
    nums = [float(part.strip()) for part in raw.split(",") if part.strip()]
    if len(nums) < 6 or len(nums) % 2 != 0:
        raise ValueError("Each --zone must have at least 3 x,y pairs")
    points = [[nums[i], nums[i + 1]] for i in range(0, len(nums), 2)]
    return ScanZoneInput(id=f"z{idx + 1}", name=f"Zone {idx + 1}", points=points)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--image", type=Path, default=None)
    parser.add_argument("--zone", action="append", default=[])
    args = parser.parse_args()

    if args.image is not None:
        image_bytes = args.image.read_bytes()
    else:
        print("No --image provided; generated a plain synthetic image (no persons expected).")
        blank = np.full((480, 640, 3), 210, dtype=np.uint8)
        ok, buf = cv2.imencode(".png", blank)
        if not ok:
            raise RuntimeError("Failed to encode synthetic image")
        image_bytes = buf.tobytes()

    zones = [_parse_zone_arg(raw, idx) for idx, raw in enumerate(args.zone)]

    config = load_config()
    store = ModelStore(config)
    status = store.load()
    repo = IncidentRepository()
    repo.init()
    bus = MessageBus(default_queue_size=int(config["simulation"]["mqtt_log_size"]))
    service = VisionService(config=config, model_store=store, repository=repo, bus=bus)

    result = service.scan(image_bytes=image_bytes, zones=zones, log_incidents=False)
    output = {
        "status": status.model_dump(mode="json"),
        "inference_ms": result.inference_ms,
        "detections": [d.model_dump(mode="json") for d in result.detections],
        "persons": [p.model_dump(mode="json") for p in result.persons],
        "scene": result.scene.model_dump(mode="json"),
    }
    print(json.dumps(output, indent=2))


if __name__ == "__main__":
    main()
