from pathlib import Path
from typing import Any

import yaml

EVAL_METRICS = (
    "persons",
    "helmets_worn",
    "helmets_missing",
    "vests_worn",
    "vests_missing",
)


def parse_labels_yaml(
    path: Path,
) -> tuple[dict[str, dict[str, int]], list[str]]:
    if not path.exists():
        return {}, []
    raw = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    images_block = raw.get("images") or {}
    verified: dict[str, dict[str, int]] = {}
    unverified: list[str] = []
    for name, entry in images_block.items():
        if not isinstance(entry, dict):
            continue
        if bool(entry.get("verified", False)):
            verified[str(name)] = {
                metric: int(entry.get(metric, 0)) for metric in EVAL_METRICS
            }
        else:
            unverified.append(str(name))
    return verified, unverified


def compute_count_proxies(
    pred_counts: list[int], true_counts: list[int]
) -> dict[str, float | int | None]:
    if len(pred_counts) != len(true_counts):
        raise ValueError("pred_counts and true_counts must have equal length")
    if not pred_counts:
        return {
            "n": 0,
            "sum_pred": 0,
            "sum_true": 0,
            "sum_min": 0,
            "recall_proxy": None,
            "precision_proxy": None,
            "mae": None,
        }
    sum_pred = sum(pred_counts)
    sum_true = sum(true_counts)
    sum_min = sum(min(p, t) for p, t in zip(pred_counts, true_counts, strict=True))
    recall_proxy = round(sum_min / sum_true, 4) if sum_true > 0 else None
    precision_proxy = round(sum_min / sum_pred, 4) if sum_pred > 0 else None
    mae = round(
        sum(abs(p - t) for p, t in zip(pred_counts, true_counts, strict=True))
        / len(pred_counts),
        4,
    )
    return {
        "n": len(pred_counts),
        "sum_pred": sum_pred,
        "sum_true": sum_true,
        "sum_min": sum_min,
        "recall_proxy": recall_proxy,
        "precision_proxy": precision_proxy,
        "mae": mae,
    }


def format_debug_table(rows: list[dict[str, Any]]) -> str:
    if not rows:
        return "(no detections)"
    header = f"{'Class':<20} {'Count':>5} {'MaxConf':>8}  Top boxes [x1,y1,x2,y2]"
    lines = [header, "-" * len(header)]
    for row in rows:
        top_str = "; ".join(
            f"{b['conf']:.2f}:{[round(v, 2) for v in b['bbox']]}"
            for b in row["top"]
        )
        lines.append(
            f"{row['class_name']!s:<20} {int(row['count']):>5} {float(row['max_conf']):>8.4f}  {top_str}"
        )
    return "\n".join(lines)


def format_eval_table(rows: list[dict[str, Any]]) -> str:
    if not rows:
        return "(no evaluation rows)"
    header = f"{'Model':<42} {'imgsz':>5} {'conf':>5} {'Metric':<16} {'Recall':>7} {'Prec':>7} {'MAE':>7}"
    lines = [header, "-" * len(header)]
    for row in rows:
        rec = "--" if row["recall_proxy"] is None else f"{row['recall_proxy']:.3f}"
        prec = "--" if row["precision_proxy"] is None else f"{row['precision_proxy']:.3f}"
        mae = "--" if row["mae"] is None else f"{row['mae']:.3f}"
        lines.append(
            f"{row['model']!s:<42} {int(row['imgsz']):>5} {float(row['conf']):>5.2f} {row['metric']!s:<16} {rec:>7} {prec:>7} {mae:>7}"
        )
    return "\n".join(lines)
