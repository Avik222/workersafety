import json
import threading
from pathlib import Path
from typing import Any

from huggingface_hub import hf_hub_download
from ultralytics import YOLO

from backend.common.paths import models_dir
from backend.vision.models import VisionStatus

CANONICAL_ROLES = ("person", "helmet", "no_helmet", "vest", "no_vest")
PPE_ROLES = ("helmet", "no_helmet", "vest", "no_vest")


def normalize_class_name(name: str) -> str:
    return " ".join(name.lower().replace("-", " ").replace("_", " ").split())


def build_role_map(
    names: dict[int, str], class_aliases: dict[str, list[str]]
) -> tuple[dict[int, str], dict[str, str]]:
    alias_lookup: dict[str, str] = {}
    for role, aliases in class_aliases.items():
        for alias in aliases:
            alias_lookup[normalize_class_name(alias)] = role

    id_to_role: dict[int, str] = {}
    canonical_classes: dict[str, str] = {}
    for cls_id, raw_name in names.items():
        normalized = normalize_class_name(str(raw_name))
        role = alias_lookup.get(normalized)
        if role in CANONICAL_ROLES:
            id_to_role[int(cls_id)] = role
            if role not in canonical_classes:
                canonical_classes[role] = str(raw_name)
    return id_to_role, canonical_classes


def is_ppe_capable(canonical_classes: dict[str, str]) -> bool:
    return "person" in canonical_classes and any(
        role in canonical_classes for role in PPE_ROLES
    )


class ModelStore:
    def __init__(self, config: dict[str, Any]) -> None:
        self._config = config
        self._lock = threading.RLock()
        self._status = VisionStatus(state="not_loaded")
        self._model: Any = None
        self._id_to_role: dict[int, str] = {}

    def status(self) -> VisionStatus:
        with self._lock:
            return self._status.model_copy(deep=True)

    def get_model(self) -> Any:
        with self._lock:
            return self._model

    def get_id_to_role(self) -> dict[int, str]:
        with self._lock:
            return dict(self._id_to_role)

    def _write_metadata(self, status: VisionStatus) -> None:
        target = models_dir() / "vision_model.json"
        payload = status.model_dump(mode="json")
        target.write_text(json.dumps(payload, indent=2), encoding="utf-8")

    def _try_load_candidate(
        self, repo_id: str, filename: str, cache_dir: Path
    ) -> tuple[Any, dict[int, str], dict[str, str]]:
        weights_path = hf_hub_download(
            repo_id=repo_id,
            filename=filename,
            cache_dir=str(cache_dir),
        )
        model = YOLO(weights_path)
        raw_names = getattr(model, "names", {})
        if isinstance(raw_names, list):
            names_dict = {idx: str(name) for idx, name in enumerate(raw_names)}
        else:
            names_dict = {int(k): str(v) for k, v in raw_names.items()}
        id_to_role, canonical_classes = build_role_map(
            names_dict, self._config["vision"]["class_aliases"]
        )
        return model, id_to_role, canonical_classes

    def load(self) -> VisionStatus:
        with self._lock:
            if self._status.state in ("loaded", "fallback") and self._model is not None:
                return self._status.model_copy(deep=True)

            self._status = VisionStatus(state="loading")
            vision_cfg = self._config["vision"]
            cache_dir = models_dir()
            errors: list[str] = []

            for candidate in vision_cfg.get("model_candidates", []):
                repo_id = str(candidate["repo_id"])
                filename = str(candidate["filename"])
                try:
                    model, id_to_role, canonical_classes = self._try_load_candidate(
                        repo_id, filename, cache_dir
                    )
                    if "person" not in canonical_classes:
                        errors.append(f"{repo_id}/{filename}: missing person class")
                        continue
                    self._model = model
                    self._id_to_role = id_to_role
                    self._status = VisionStatus(
                        state="loaded",
                        repo_id=repo_id,
                        filename=filename,
                        is_fallback=False,
                        ppe_capable=is_ppe_capable(canonical_classes),
                        classes=canonical_classes,
                        message=None,
                    )
                    self._write_metadata(self._status)
                    return self._status.model_copy(deep=True)
                except (OSError, RuntimeError, ValueError, KeyError, ImportError) as exc:
                    errors.append(f"{repo_id}/{filename}: {exc}")

            fallback_cfg = vision_cfg.get("fallback_model")
            if fallback_cfg:
                fb_repo = str(fallback_cfg["repo_id"])
                fb_file = str(fallback_cfg["filename"])
                try:
                    model, id_to_role, canonical_classes = self._try_load_candidate(
                        fb_repo, fb_file, cache_dir
                    )
                    self._model = model
                    self._id_to_role = id_to_role
                    self._status = VisionStatus(
                        state="fallback",
                        repo_id=fb_repo,
                        filename=fb_file,
                        is_fallback=True,
                        ppe_capable=is_ppe_capable(canonical_classes),
                        classes=canonical_classes,
                        message="PPE model unavailable, using person-only fallback",
                    )
                    self._write_metadata(self._status)
                    return self._status.model_copy(deep=True)
                except (OSError, RuntimeError, ValueError, KeyError, ImportError) as exc:
                    errors.append(f"{fb_repo}/{fb_file}: {exc}")

            detail = "; ".join(errors) if errors else "no candidates configured"
            self._model = None
            self._id_to_role = {}
            self._status = VisionStatus(
                state="unavailable",
                repo_id=None,
                filename=None,
                is_fallback=False,
                ppe_capable=False,
                classes={},
                message=(
                    "Vision model could not be loaded. Run POST /api/v1/vision/warmup "
                    "(or make warmup-vision), check internet access, and see README. "
                    f"Details: {detail}"
                ),
            )
            self._write_metadata(self._status)
            return self._status.model_copy(deep=True)
