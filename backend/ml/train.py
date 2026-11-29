import json
from pathlib import Path
from typing import Any

import joblib
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import confusion_matrix, f1_score, precision_score, recall_score
from sklearn.model_selection import train_test_split

from backend.common.config import load_config
from backend.common.paths import models_dir
from backend.core.risk import worker_risk
from backend.ml.synthetic import generate_samples


def compute_binary_metrics(
    y_true: list[int], y_pred: list[int]
) -> dict[str, float]:
    precision = float(precision_score(y_true, y_pred, zero_division=0))
    recall = float(recall_score(y_true, y_pred, zero_division=0))
    f1 = float(f1_score(y_true, y_pred, zero_division=0))
    tn, fp, _fn, _tp = confusion_matrix(y_true, y_pred, labels=[0, 1]).ravel()
    false_alarm_rate = float(fp / (fp + tn)) if (fp + tn) > 0 else 0.0
    return {
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "f1": round(f1, 4),
        "false_alarm_rate": round(false_alarm_rate, 4),
    }


def train_and_save(
    config: dict[str, Any] | None = None,
    output_dir: Path | None = None,
    n_samples: int | None = None,
) -> dict[str, Any]:
    cfg = load_config() if config is None else config
    ml_cfg = cfg["ml"]
    target_dir = models_dir() if output_dir is None else output_dir
    target_dir.mkdir(parents=True, exist_ok=True)

    sample_count = int(ml_cfg["synthetic_samples"]) if n_samples is None else n_samples
    seed = int(cfg["app"]["seed"])
    vectors, labels, raw_samples = generate_samples(sample_count, cfg, seed=seed)

    indices = list(range(len(vectors)))
    train_idx, test_idx = train_test_split(
        indices,
        test_size=float(ml_cfg["test_size"]),
        random_state=seed,
        stratify=labels,
    )

    x_train = [vectors[i] for i in train_idx]
    y_train = [labels[i] for i in train_idx]
    x_test = [vectors[i] for i in test_idx]
    y_test = [labels[i] for i in test_idx]

    rf_cfg = ml_cfg["rf"]
    clf = RandomForestClassifier(
        n_estimators=int(rf_cfg["n_estimators"]),
        max_depth=int(rf_cfg["max_depth"]),
        random_state=int(rf_cfg["random_state"]),
    )
    clf.fit(x_train, y_train)

    threshold = float(ml_cfg["decision_probability"])
    y_prob = clf.predict_proba(x_test)[:, 1]
    y_pred_model = [1 if float(p) >= threshold else 0 for p in y_prob]
    model_metrics = compute_binary_metrics(y_test, y_pred_model)

    first_zone = cfg["site"]["zones"][0]
    high_min = int(cfg["risk"]["levels"]["high_min"])
    y_pred_rule: list[int] = []
    for i in test_idx:
        sensors, in_zone = raw_samples[i]
        zone = first_zone if in_zone else None
        score = worker_risk(sensors, zone, cfg).score
        y_pred_rule.append(1 if score >= high_min else 0)
    rule_metrics = compute_binary_metrics(y_test, y_pred_rule)

    model_path = target_dir / ml_cfg["hazard_model_file"]
    metrics_path = target_dir / ml_cfg["metrics_file"]

    joblib.dump(clf, model_path)

    metrics_payload = {
        "trained_on": "synthetic",
        "n_train": len(train_idx),
        "n_test": len(test_idx),
        **model_metrics,
        "rule_baseline": rule_metrics,
        "caveat": "Measured against synthetic labels, not real incidents.",
    }
    metrics_path.write_text(json.dumps(metrics_payload, indent=2), encoding="utf-8")
    return metrics_payload


def main() -> None:
    metrics = train_and_save()
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
