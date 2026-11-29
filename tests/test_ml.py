import json
from pathlib import Path

from backend.common.config import load_config
from backend.core.models import Sensors
from backend.ml.predictor import HazardPredictor, NullPredictor
from backend.ml.synthetic import is_hazardous
from backend.ml.train import train_and_save


def _sensors(**overrides) -> Sensors:
    base = {
        "heart_rate_bpm": 78,
        "gas_ppm": 4.0,
        "heat_c": 31.0,
        "noise_db": 68.0,
        "fall_detected": False,
        "sos_pressed": False,
        "helmet_on": True,
        "vest_on": True,
    }
    base.update(overrides)
    return Sensors(**base)


def test_label_rules_deterministic() -> None:
    cfg = load_config()
    assert is_hazardous(_sensors(), False, cfg) == 0
    assert is_hazardous(_sensors(fall_detected=True), False, cfg) == 1
    assert is_hazardous(_sensors(sos_pressed=True), False, cfg) == 1
    assert is_hazardous(_sensors(helmet_on=False), False, cfg) == 0
    assert is_hazardous(_sensors(helmet_on=False), True, cfg) == 1
    assert is_hazardous(_sensors(gas_ppm=70.0), True, cfg) == 1
    assert is_hazardous(_sensors(gas_ppm=70.0), False, cfg) == 0


def test_train_and_predictor(tmp_path: Path) -> None:
    cfg = load_config()
    missing = HazardPredictor.load(tmp_path / "absent.joblib")
    assert isinstance(missing, NullPredictor)
    assert missing.probability(_sensors(fall_detected=True), False) is None

    metrics = train_and_save(config=cfg, output_dir=tmp_path, n_samples=400)
    model_path = tmp_path / cfg["ml"]["hazard_model_file"]
    metrics_path = tmp_path / cfg["ml"]["metrics_file"]
    assert model_path.exists()
    assert metrics_path.exists()

    saved = json.loads(metrics_path.read_text(encoding="utf-8"))
    expected_keys = {
        "trained_on",
        "n_train",
        "n_test",
        "precision",
        "recall",
        "f1",
        "false_alarm_rate",
        "rule_baseline",
        "caveat",
    }
    assert expected_keys.issubset(saved.keys())
    assert saved["trained_on"] == "synthetic"
    assert set(saved["rule_baseline"].keys()) == {
        "precision",
        "recall",
        "f1",
        "false_alarm_rate",
    }
    assert metrics["n_train"] + metrics["n_test"] == 400

    predictor = HazardPredictor.load(model_path)
    assert isinstance(predictor, HazardPredictor)

    fall_probs = [
        predictor.probability(
            _sensors(fall_detected=True, gas_ppm=float(g)),
            in_zone=(g % 2 == 0),
        )
        for g in range(0, 100, 5)
    ]
    hits = sum(1 for p in fall_probs if p is not None and p >= 0.5)
    assert hits / len(fall_probs) > 0.9
