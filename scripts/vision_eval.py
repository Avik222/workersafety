import json
from copy import deepcopy
from typing import Any

import cv2
from huggingface_hub import hf_hub_download
from ultralytics import YOLO

from backend.common.config import load_config
from backend.common.paths import data_dir, models_dir
from backend.core.bus import MessageBus
from backend.db.incidents import IncidentRepository
from backend.vision.association import associate_detections
from backend.vision.eval_utils import (
    EVAL_METRICS,
    compute_count_proxies,
    format_eval_table,
    parse_labels_yaml,
)
from backend.vision.model_store import ModelStore, build_role_map, is_ppe_capable
from backend.vision.models import RawDetection
from backend.vision.service import VisionService

DISCOVERED_MODELS = [
    ("Hansung-Cho/yolov8-ppe-detection", "best.pt", False),
    ("Hexmon/vyra-yolo-ppe-detection", "best.pt", False),
    ("melihuzunoglu/ppe-detection", "best.pt", False),
    ("iaac-maai/2627-t1-aim1-example-ppe-detector", "model.pt", False),
    ("leeyunjai/yolo11-ppe", "ppe-11s.pt", False),
]

COCO_REFERENCE = [
    ("Ultralytics/YOLOv8", "yolov8s.pt", True),
    ("Ultralytics/YOLOv8", "yolov8m.pt", True),
]


def _extra_aliases(config: dict[str, Any]) -> dict[str, list[str]]:
    aliases = deepcopy(config["vision"]["class_aliases"])
    aliases["person"] = list(set(aliases["person"] + ["worker", "human"]))
    aliases["helmet"] = list(set(aliases["helmet"] + ["hard_hat"]))
    return aliases


def _predict_counts(
    model: Any,
    image_bgr: Any,
    id_to_role: dict[int, str],
    names_dict: dict[int, str],
    available_roles: set[str],
    ppe_capable: bool,
    config: dict[str, Any],
    imgsz: int,
    conf: float,
) -> dict[str, int]:
    results = model.predict(
        source=image_bgr,
        conf=conf,
        iou=float(config["vision"]["iou_threshold"]),
        imgsz=imgsz,
        device=str(config["vision"]["device"]),
        verbose=False,
    )
    raw_detections: list[RawDetection] = []
    if results and results[0].boxes is not None and len(results[0].boxes) > 0:
        boxes = results[0].boxes
        for bbox, score, cls_val in zip(
            boxes.xyxyn.cpu().tolist(),
            boxes.conf.cpu().tolist(),
            boxes.cls.cpu().tolist(),
            strict=True,
        ):
            cls_id = int(cls_val)
            role = id_to_role.get(cls_id, "other")
            label = names_dict.get(cls_id, role)
            raw_detections.append(
                RawDetection(
                    role=role,
                    label=label,
                    confidence=float(score),
                    bbox=[float(v) for v in bbox],
                )
            )

    persons, _ = associate_detections(
        raw_detections,
        available_roles,
        ppe_capable,
        config["vision"]["association"],
    )
    return {
        "persons": len(persons),
        "helmets_worn": sum(1 for p in persons if p.helmet_status == "worn"),
        "helmets_missing": sum(1 for p in persons if p.helmet_status == "missing"),
        "vests_worn": sum(1 for p in persons if p.vest_status == "worn"),
        "vests_missing": sum(1 for p in persons if p.vest_status == "missing"),
    }


def main() -> None:
    config = load_config()
    samples_dir = data_dir() / "samples"
    labels_path = samples_dir / "labels.yaml"
    verified_labels, unverified = parse_labels_yaml(labels_path)

    print(
        f"Verified images: {len(verified_labels)} | Unverified (ignored): {len(unverified)}"
    )
    if unverified:
        print(f"Unverified entries skipped: {', '.join(unverified)}")

    eval_cfg = config["vision"]["eval"]
    imgsz_options = [int(x) for x in eval_cfg["imgsz_options"]]
    conf_options = [float(x) for x in eval_cfg["conf_options"]]

    output_path = models_dir() / "vision_eval.json"
    if not verified_labels:
        payload = {
            "note": "Count-based proxies on a tiny hand-labelled set, not mAP.",
            "verified_images": 0,
            "unverified_images": unverified,
            "results": [],
            "best": {},
        }
        output_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
        print(
            "No verified: true images in data/samples/labels.yaml. Wrote empty report to",
            output_path,
        )
        return

    loaded_images: list[tuple[str, Any, dict[str, int]]] = []
    for filename, counts in verified_labels.items():
        img = cv2.imread(str(samples_dir / filename))
        if img is not None:
            loaded_images.append((filename, img, counts))

    specs: list[tuple[str, str, bool]] = [
        (str(c["repo_id"]), str(c["filename"]), False)
        for c in config["vision"]["pipeline"]["ppe_detector"]["candidates"]
    ]
    seen_ids = {s[0] for s in specs}
    for repo_id, fn, coco_only in DISCOVERED_MODELS + COCO_REFERENCE:
        if repo_id not in seen_ids or coco_only:
            specs.append((repo_id, fn, coco_only))
            seen_ids.add(repo_id)

    aliases = _extra_aliases(config)
    cache_dir = models_dir()
    rows: list[dict[str, Any]] = []

    for repo_id, filename, coco_only in specs:
        model_label = f"{repo_id}:{filename}"
        try:
            weights_path = hf_hub_download(
                repo_id=repo_id, filename=filename, cache_dir=str(cache_dir)
            )
            model = YOLO(weights_path)
        except (OSError, RuntimeError, ValueError, KeyError, ImportError) as exc:
            print(f"Skipping {model_label}: {exc}")
            continue

        raw_names = getattr(model, "names", {})
        names_dict = (
            {i: str(n) for i, n in enumerate(raw_names)}
            if isinstance(raw_names, list)
            else {int(k): str(v) for k, v in raw_names.items()}
        )
        id_to_role, canonical = build_role_map(names_dict, aliases)
        ppe_cap = False if coco_only else is_ppe_capable(canonical)
        avail_roles = {"person"} if coco_only else set(canonical.keys())

        for imgsz in imgsz_options:
            for conf in conf_options:
                preds_by_metric: dict[str, list[int]] = {m: [] for m in EVAL_METRICS}
                trues_by_metric: dict[str, list[int]] = {m: [] for m in EVAL_METRICS}
                for _fname, img_bgr, true_counts in loaded_images:
                    pred_counts = _predict_counts(
                        model,
                        img_bgr,
                        id_to_role,
                        names_dict,
                        avail_roles,
                        ppe_cap,
                        config,
                        imgsz,
                        conf,
                    )
                    for m in EVAL_METRICS:
                        preds_by_metric[m].append(pred_counts[m])
                        trues_by_metric[m].append(true_counts[m])

                metrics_to_emit = ("persons",) if coco_only else EVAL_METRICS
                for m in metrics_to_emit:
                    proxy = compute_count_proxies(
                        preds_by_metric[m], trues_by_metric[m]
                    )
                    rows.append(
                        {
                            "model": model_label,
                            "imgsz": imgsz,
                            "conf": conf,
                            "metric": m,
                            **proxy,
                        }
                    )

    store = ModelStore(config)
    store.load()
    repo = IncidentRepository()
    repo.init()
    bus = MessageBus()
    v2_svc = VisionService(config=config, model_store=store, repository=repo, bus=bus)
    for conf in conf_options:
        preds_by_metric = {m: [] for m in EVAL_METRICS}
        trues_by_metric = {m: [] for m in EVAL_METRICS}
        for fname, _img_bgr, true_counts in loaded_images:
            img_bytes = (samples_dir / fname).read_bytes()
            res = v2_svc.scan(img_bytes, zones=[], conf=conf, log_incidents=False)
            pred_counts = {
                "persons": len(res.persons),
                "helmets_worn": sum(1 for p in res.persons if p.helmet == "worn"),
                "helmets_missing": sum(1 for p in res.persons if p.helmet == "missing"),
                "vests_worn": sum(1 for p in res.persons if p.vest == "worn"),
                "vests_missing": sum(1 for p in res.persons if p.vest == "missing"),
            }
            for m in EVAL_METRICS:
                preds_by_metric[m].append(pred_counts[m])
                trues_by_metric[m].append(true_counts[m])
        for m in EVAL_METRICS:
            proxy = compute_count_proxies(preds_by_metric[m], trues_by_metric[m])
            rows.append(
                {
                    "model": "pipeline_v2",
                    "imgsz": int(config["vision"]["pipeline"]["ppe_detector"]["imgsz"]),
                    "conf": conf,
                    "metric": m,
                    **proxy,
                }
            )

    best: dict[str, Any] = {}
    for m in EVAL_METRICS:
        candidates = [r for r in rows if r["metric"] == m and r["recall_proxy"] is not None]
        if candidates:
            best[m] = max(
                candidates,
                key=lambda r: (
                    float(r["recall_proxy"]),
                    float(r["precision_proxy"] or 0.0),
                    -float(r["mae"] or 999.0),
                ),
            )

    payload = {
        "note": "Count-based proxies on a tiny hand-labelled set, not mAP.",
        "verified_images": len(loaded_images),
        "unverified_images": unverified,
        "results": rows,
        "best": best,
    }
    output_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    print("Note: Count-based proxies on a tiny hand-labelled set, not mAP.")
    print(format_eval_table(rows))
    print("\nSaved full evaluation to", output_path)


if __name__ == "__main__":
    main()
