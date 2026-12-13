import argparse
import json
import time
from pathlib import Path

import cv2
import numpy as np

from backend.common.config import load_config
from backend.common.paths import data_dir
from backend.core.bus import MessageBus
from backend.db.incidents import IncidentRepository
from backend.vision.model_store import ModelStore
from backend.vision.models import ScanZoneInput
from backend.vision.service import VisionService
from backend.vision.video.jobs import VideoJobStore
from backend.vision.video.service import VideoAnalysisService


def _parse_zone(raw_zone: str | None) -> list[ScanZoneInput]:
    if not raw_zone:
        return []
    coords = [float(x.strip()) for x in raw_zone.split(",") if x.strip()]
    if len(coords) < 6 or len(coords) % 2 != 0:
        raise ValueError("Zone must have at least 3 x,y pairs")
    points = [[coords[i], coords[i + 1]] for i in range(0, len(coords), 2)]
    return [ScanZoneInput(id="smoke_zone", name="Smoke Zone", points=points)]


def _generate_synthetic_video(path: Path) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(str(path), fourcc, 10.0, (320, 240))
    for i in range(30):
        frame = np.full((240, 320, 3), 120, dtype=np.uint8)
        cv2.putText(frame, f"t={i/10:.1f}s", (20, 40), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2)
        writer.write(frame)
    writer.release()
    return path


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--video", type=str, default=None)
    parser.add_argument("--zone", type=str, default=None)
    args = parser.parse_args()

    cfg = load_config()
    zones = _parse_zone(args.zone)

    if args.video:
        src_path = Path(args.video)
        if not src_path.exists():
            raise FileNotFoundError(f"Video not found: {src_path}")
        tmp_copy = data_dir() / str(cfg["video"]["temp_dir"]) / f"smoke_{src_path.name}"
        tmp_copy.parent.mkdir(parents=True, exist_ok=True)
        tmp_copy.write_bytes(src_path.read_bytes())
        video_path = tmp_copy
        is_synthetic = False
    else:
        video_path = _generate_synthetic_video(
            data_dir() / str(cfg["video"]["temp_dir"]) / "smoke_synthetic.mp4"
        )
        is_synthetic = True

    store = ModelStore(cfg)
    repo = IncidentRepository()
    repo.init()
    bus = MessageBus(default_queue_size=int(cfg["simulation"]["mqtt_log_size"]))
    vision_svc = VisionService(cfg, store, repo, bus)
    job_store = VideoJobStore(
        max_concurrent=int(cfg["video"]["job"]["max_concurrent"]),
        ttl_s=float(cfg["video"]["job"]["ttl_s"]),
    )
    video_svc = VideoAnalysisService(vision_svc, job_store, cfg)

    job_id = video_svc.submit_video(video_path, zones, conf=None, sample_fps=None, log_incidents=False)
    while True:
        status = job_store.get_status(job_id)
        if status is None or status.state in ("done", "failed", "cancelled"):
            break
        time.sleep(0.1)

    if status is None or status.state != "done" or status.result is None:
        raise RuntimeError(f"Video smoke failed: {status}")

    output = {
        "synthetic_clip": is_synthetic,
        "summary": status.result.summary.model_dump(mode="json"),
        "timings": status.result.timings.model_dump(mode="json"),
    }
    print(json.dumps(output, indent=2))


if __name__ == "__main__":
    main()
