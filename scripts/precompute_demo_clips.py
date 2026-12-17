import json
from pathlib import Path
import shutil
import time

from backend.common.config import load_config
from backend.common.paths import data_dir
from backend.core.bus import MessageBus
from backend.db.incidents import IncidentRepository
from backend.vision.model_store import ModelStore
from backend.vision.models import ScanZoneInput
from backend.vision.service import VisionService
from backend.vision.video.jobs import VideoJobStore
from backend.vision.video.service import VideoAnalysisService

DEMO_SPECS = [
    {
        "id": "site_walk",
        "title": "Site Walk (10.1s)",
        "source": "data/video_tmp/clip1.mp4",
        "zones": [
            {
                "id": "zone_excavation",
                "name": "Excavation Pit",
                "points": [[0.55, 0.45], [0.95, 0.45], [0.95, 0.95], [0.55, 0.95]],
            }
        ],
    },
    {
        "id": "ppe_check",
        "title": "PPE & Vest Check (6.2s)",
        "source": "data/video_tmp/19832481-hd_1920_1080_25fps.mp4",
        "zones": [
            {
                "id": "zone_scaffold",
                "name": "Scaffold Edge",
                "points": [[0.05, 0.5], [0.45, 0.5], [0.45, 0.95], [0.05, 0.95]],
            }
        ],
    },
    {
        "id": "crane_zone",
        "title": "Active Work Zone (4.8s)",
        "source": "data/video_tmp/10810473-hd_1920_1080_30fps.mp4",
        "zones": [
            {
                "id": "zone_crane",
                "name": "Crane Swing",
                "points": [[0.3, 0.4], [0.75, 0.4], [0.75, 0.92], [0.3, 0.92]],
            }
        ],
    },
]


def main() -> None:
    cfg = load_config()
    out_dir = data_dir() / "demo_clips"
    out_dir.mkdir(parents=True, exist_ok=True)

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

    manifest = []
    for spec in DEMO_SPECS:
        src = Path(spec["source"])
        if not src.exists():
            print(f"Skipping missing {src}")
            continue
        clip_id = spec["id"]
        dst_video = out_dir / f"{clip_id}.mp4"
        shutil.copy2(src, dst_video)

        tmp_work = out_dir / f"_work_{clip_id}.mp4"
        shutil.copy2(src, tmp_work)

        zones = [ScanZoneInput(**z) for z in spec["zones"]]
        job_id = video_svc.submit_video(
            tmp_work,
            zones,
            conf=None,
            sample_fps=None,
            log_incidents=False,
        )
        while True:
            status = job_store.get_status(job_id)
            if status is None or status.state in ("done", "failed", "cancelled"):
                break
            time.sleep(0.1)

        if status is None or status.state != "done" or status.result is None:
            raise RuntimeError(f"Failed precomputing {clip_id}: {status}")

        payload = {
            "id": clip_id,
            "title": spec["title"],
            "zones": spec["zones"],
            "result": status.result.model_dump(mode="json"),
        }
        (out_dir / f"{clip_id}.json").write_text(
            json.dumps(payload), encoding="utf-8"
        )
        manifest.append(
            {
                "id": clip_id,
                "title": spec["title"],
                "duration_s": status.result.video.duration_s,
                "unique_persons": status.result.summary.unique_persons,
                "violation_episodes": status.result.summary.violation_episodes,
            }
        )
        print(
            f"Precomputed {clip_id}: {status.result.summary.unique_persons} persons, "
            f"{status.result.summary.violation_episodes} episodes"
        )

    (out_dir / "manifest.json").write_text(
        json.dumps(manifest, indent=2), encoding="utf-8"
    )
    print("Done.")


if __name__ == "__main__":
    main()
