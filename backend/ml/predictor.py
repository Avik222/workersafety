from pathlib import Path
from typing import Any

import joblib

from backend.common.config import load_config
from backend.common.paths import models_dir
from backend.core.models import Sensors
from backend.ml.features import to_vector


class NullPredictor:
    def probability(self, effective_sensors: Sensors, in_zone: bool) -> float | None:
        return None


class HazardPredictor:
    def __init__(self, model: Any) -> None:
        self._model = model

    @classmethod
    def load(
        cls, model_path: Path | None = None
    ) -> "HazardPredictor | NullPredictor":
        if model_path is None:
            cfg = load_config()
            model_path = models_dir() / cfg["ml"]["hazard_model_file"]
        if not model_path.exists():
            return NullPredictor()
        model = joblib.load(model_path)
        return cls(model)

    def probability(self, effective_sensors: Sensors, in_zone: bool) -> float | None:
        vector = to_vector(effective_sensors, in_zone)
        prob = float(self._model.predict_proba([vector])[0][1])
        return round(prob, 4)
