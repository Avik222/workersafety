import json
from datetime import UTC, datetime
from typing import Any

import numpy as np

from backend.common.paths import models_dir
from backend.core.models import format_utc_z
from backend.runtime import SiteRuntime


def compute_percentiles(values: list[float]) -> dict[str, Any]:
    if not values:
        return {"n": 0, "p50": None, "p95": None}
    arr = np.asarray(values, dtype=float)
    p50 = round(float(np.percentile(arr, 50)), 2)
    p95 = round(float(np.percentile(arr, 95)), 2)
    return {"n": len(values), "p50": p50, "p95": p95}


def build_analytics_summary(runtime: SiteRuntime) -> dict[str, Any]:
    counts = runtime.repository.counts()
    by_worker = runtime.repository.counts_by_worker()
    raw_history = runtime.simulator.history()

    history_out = [
        {
            "tick": entry["tick"],
            "ts": entry["ts"],
            "site_peak": entry["site_peak"],
            "shift_score": entry["shift_score"],
            "zones": entry["zones"],
        }
        for entry in raw_history
    ]

    worker_stats: list[dict[str, Any]] = []
    for w_cfg in runtime.config["site"]["workers"]:
        wid = str(w_cfg["id"])
        scores = [
            int(entry["worker_scores"][wid])
            for entry in raw_history
            if "worker_scores" in entry and wid in entry["worker_scores"]
        ]
        peak = max(scores) if scores else 0
        mean = round(sum(scores) / len(scores), 2) if scores else 0.0
        worker_stats.append(
            {
                "worker_id": wid,
                "name": str(w_cfg["name"]),
                "peak_score": peak,
                "mean_score": mean,
                "incidents": by_worker.get(wid, 0),
            }
        )

    return {
        "generated_at": format_utc_z(datetime.now(UTC)),
        "totals": {
            "incidents": counts["total"],
            "unacknowledged": counts["unacknowledged"],
        },
        "by_type": counts["by_type"],
        "by_severity": counts["by_severity"],
        "by_source": counts["by_source"],
        "history": history_out,
        "worker_stats": worker_stats,
    }


def _load_hazard_metrics(config: dict[str, Any]) -> dict[str, Any]:
    metrics_filename = str(config["ml"]["metrics_file"])
    path = models_dir() / metrics_filename
    if not path.exists():
        return {
            "available": False,
            "trained_on": None,
            "n_train": None,
            "n_test": None,
            "precision": None,
            "recall": None,
            "f1": None,
            "false_alarm_rate": None,
            "rule_baseline": None,
            "caveat": None,
        }
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return {
            "available": True,
            "trained_on": data.get("trained_on"),
            "n_train": data.get("n_train"),
            "n_test": data.get("n_test"),
            "precision": data.get("precision"),
            "recall": data.get("recall"),
            "f1": data.get("f1"),
            "false_alarm_rate": data.get("false_alarm_rate"),
            "rule_baseline": data.get("rule_baseline"),
            "caveat": data.get("caveat"),
        }
    except (OSError, json.JSONDecodeError):
        return {
            "available": False,
            "trained_on": None,
            "n_train": None,
            "n_test": None,
            "precision": None,
            "recall": None,
            "f1": None,
            "false_alarm_rate": None,
            "rule_baseline": None,
            "caveat": None,
        }


def _load_vision_eval() -> dict[str, Any] | None:
    path = models_dir() / "vision_eval.json"
    if not path.exists():
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        n_images = int(data.get("verified_images", 0))
        if n_images <= 0:
            return None
        return {
            "n_images": n_images,
            "kind": "count_proxy",
            "note": data.get(
                "note",
                "Count-based proxies on hand-verified images, not mAP.",
            ),
            "settings": data.get("best", {}),
            "metrics": data.get("results", []),
        }
    except (OSError, json.JSONDecodeError, TypeError, ValueError):
        return None


def build_analytics_benchmarks(runtime: SiteRuntime) -> dict[str, Any]:
    vision_status = runtime.vision_store.status()
    vision_cfg = runtime.config["vision"]

    return {
        "literature": list(runtime.config["benchmarks"]["literature"]),
        "hazard_model": _load_hazard_metrics(runtime.config),
        "runtime": {
            "risk_scoring_ms": compute_percentiles(
                runtime.simulator.risk_timings_ms()
            ),
            "alert_latency_ms": compute_percentiles(
                runtime.repository.recent_alert_latencies(500)
            ),
            "vision_inference_ms": compute_percentiles(
                list(runtime.vision_service.inference_latencies_ms)
            ),
        },
        "vision_model": {
            "repo_id": vision_status.repo_id,
            "state": vision_status.state,
            "reported_metrics": vision_cfg.get("reported_metrics"),
            "source_url": vision_cfg.get("reported_metrics_source_url"),
        },
        "vision_eval": _load_vision_eval(),
    }


def build_analytics_architecture(runtime: SiteRuntime) -> dict[str, Any]:
    arch = runtime.config["architecture"]
    counts = runtime.repository.counts()
    return {
        "layers": list(arch["layers"]),
        "flows": list(arch["flows"]),
        "live": {
            "messages_total": runtime.bus.total_messages,
            "messages_per_sec": runtime.bus.messages_per_sec(),
            "incidents_total": counts["total"],
        },
    }
