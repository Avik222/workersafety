import argparse
import json
from collections import defaultdict
from pathlib import Path
from typing import Any

import cv2
from huggingface_hub import hf_hub_download
from ultralytics import YOLO

from backend.common.config import load_config
from backend.common.paths import data_dir, models_dir
from backend.core.bus import MessageBus
from backend.db.incidents import IncidentRepository
from backend.vision.eval_utils import format_debug_table
from backend.vision.model_store import ModelStore
from backend.vision.service import VisionService

COCO_REFERENCE_MODELS = [
    ("Ultralytics/YOLOv8", "yolov8s.pt", True),
    ("Ultralytics/YOLOv8", "yolov8m.pt", True),
]


def _parse_model_specs(
    raw_models: str, config: dict[str, Any]
) -> list[tuple[str, str, bool]]:
    if raw_models.strip().lower() == "config":
        specs = [
            (str(c["repo_id"]), str(c["filename"]), False)
            for c in config["vision"]["pipeline"]["ppe_detector"]["candidates"]
        ]
        specs.extend(COCO_REFERENCE_MODELS)
        return specs

    specs: list[tuple[str, str, bool]] = []
    for item in raw_models.split(","):
        token = item.strip()
        if not token:
            continue
        if ":" in token:
            repo_id, filename = token.split(":", 1)
        else:
            repo_id, filename = token, "best.pt"
        coco_only = repo_id.lower() == "ultralytics/yolov8"
        specs.append((repo_id, filename, coco_only))
    return specs


def _slug(repo_id: str, filename: str) -> str:
    return f"{repo_id}_{filename}".replace("/", "_").replace(".", "_")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--image", type=Path, required=True)
    parser.add_argument("--models", default="config")
    parser.add_argument("--conf", type=float, default=0.05)
    parser.add_argument("--imgsz", default="640,960,1280")
    args = parser.parse_args()

    config = load_config()
    image_bytes = args.image.read_bytes()
    image_bgr = cv2.imread(str(args.image))
    if image_bgr is None:
        raise RuntimeError(f"Failed to read image: {args.image}")

    imgsz_list = [int(x.strip()) for x in args.imgsz.split(",") if x.strip()]
    specs = _parse_model_specs(args.models, config)

    debug_dir = data_dir() / "debug"
    debug_dir.mkdir(parents=True, exist_ok=True)

    print("=== CURRENT PRODUCTION PIPELINE (at config.vision.conf_default) ===")
    store = ModelStore(config)
    store.load()
    repo = IncidentRepository()
    repo.init()
    bus = MessageBus(default_queue_size=int(config["simulation"]["mqtt_log_size"]))
    svc = VisionService(config=config, model_store=store, repository=repo, bus=bus)
    prod_res = svc.scan(image_bytes=image_bytes, zones=[], log_incidents=False)
    print(
        json.dumps(
            {
                "model": prod_res.model,
                "conf": prod_res.conf,
                "inference_ms": prod_res.inference_ms,
                "detections": [d.model_dump(mode="json") for d in prod_res.detections],
                "persons": [p.model_dump(mode="json") for p in prod_res.persons],
                "violations": prod_res.violations,
                "scene": prod_res.scene.model_dump(mode="json"),
            },
            indent=2,
        )
    )

    cache_dir = models_dir()
    device = str(config["vision"]["device"])
    iou = float(config["vision"]["iou_threshold"])

    for repo_id, filename, coco_person_only in specs:
        print(f"\n=== MODEL: {repo_id} ({filename}) ===")
        try:
            weights_path = hf_hub_download(
                repo_id=repo_id, filename=filename, cache_dir=str(cache_dir)
            )
            model = YOLO(weights_path)
        except (OSError, RuntimeError, ValueError, KeyError, ImportError) as exc:
            print(f"LOAD FAILED: {exc}")
            continue

        raw_names = getattr(model, "names", {})
        names_dict = (
            {i: str(n) for i, n in enumerate(raw_names)}
            if isinstance(raw_names, list)
            else {int(k): str(v) for k, v in raw_names.items()}
        )

        for imgsz in imgsz_list:
            results = model.predict(
                source=image_bgr,
                conf=args.conf,
                iou=iou,
                imgsz=imgsz,
                device=device,
                verbose=False,
            )
            grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
            annotated = image_bgr.copy()
            h, w = image_bgr.shape[:2]

            if results and results[0].boxes is not None and len(results[0].boxes) > 0:
                boxes = results[0].boxes
                for bbox, score, cls_val in zip(
                    boxes.xyxyn.cpu().tolist(),
                    boxes.conf.cpu().tolist(),
                    boxes.cls.cpu().tolist(),
                    strict=True,
                ):
                    cls_name = names_dict.get(int(cls_val), str(int(cls_val)))
                    if coco_person_only and cls_name.lower() != "person":
                        continue
                    grouped[cls_name].append({"conf": float(score), "bbox": bbox})

                    x1, y1, x2, y2 = (
                        int(bbox[0] * w),
                        int(bbox[1] * h),
                        int(bbox[2] * w),
                        int(bbox[3] * h),
                    )
                    cv2.rectangle(annotated, (x1, y1), (x2, y2), (0, 220, 255), 2)
                    cv2.putText(
                        annotated,
                        f"{cls_name} {score:.2f}",
                        (x1, max(16, y1 - 4)),
                        cv2.FONT_HERSHEY_SIMPLEX,
                        0.5,
                        (0, 220, 255),
                        1,
                    )

            rows = []
            for cls_name, dets in sorted(
                grouped.items(),
                key=lambda kv: max(d["conf"] for d in kv[1]),
                reverse=True,
            ):
                dets.sort(key=lambda d: d["conf"], reverse=True)
                rows.append(
                    {
                        "class_name": cls_name,
                        "count": len(dets),
                        "max_conf": dets[0]["conf"],
                        "top": dets[:5],
                    }
                )

            out_png = debug_dir / f"{_slug(repo_id, filename)}_{imgsz}.png"
            cv2.imwrite(str(out_png), annotated)
            print(f"--- imgsz={imgsz} conf>={args.conf} (saved {out_png}) ---")
            print(format_debug_table(rows))


if __name__ == "__main__":
    main()
