import json
import threading
from pathlib import Path
from typing import Any

from huggingface_hub import hf_hub_download
from ultralytics import YOLO

from backend.common.paths import models_dir
from backend.vision.models import (
    StageModelStatus,
    VisionPipelineStatus,
    VisionStatus,
)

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
    return any(role in canonical_classes for role in PPE_ROLES)


def _extract_names(model: Any) -> dict[int, str]:
    raw_names = getattr(model, "names", {})
    if isinstance(raw_names, list):
        return {idx: str(name) for idx, name in enumerate(raw_names)}
    return {int(k): str(v) for k, v in raw_names.items()}


class ModelStore:
    def __init__(self, config: dict[str, Any]) -> None:
        self._config = config
        self._lock = threading.RLock()
        self._status = VisionStatus(state="not_loaded")
        self._person_model: Any = None
        self._person_id_to_role: dict[int, str] = {}
        self._ppe_model: Any = None
        self._ppe_id_to_role: dict[int, str] = {}

    def status(self) -> VisionStatus:
        with self._lock:
            return self._status.model_copy(deep=True)

    def get_model(self) -> Any:
        with self._lock:
            return self._ppe_model

    def get_person_model(self) -> Any:
        with self._lock:
            return self._person_model

    def get_ppe_model(self) -> Any:
        with self._lock:
            return self._ppe_model

    def get_id_to_role(self) -> dict[int, str]:
        with self._lock:
            return dict(self._ppe_id_to_role)

    def get_person_id_to_role(self) -> dict[int, str]:
        with self._lock:
            return dict(self._person_id_to_role)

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
        names_dict = _extract_names(model)
        id_to_role, canonical_classes = build_role_map(
            names_dict, self._config["vision"]["class_aliases"]
        )
        return model, id_to_role, canonical_classes

    def load(self) -> VisionStatus:
        with self._lock:
            if (
                self._status.state in ("loaded", "fallback")
                and (self._ppe_model is not None or self._person_model is not None)
            ):
                return self._status.model_copy(deep=True)

            self._status = VisionStatus(state="loading")
            vision_cfg = self._config["vision"]
            pipeline_cfg = vision_cfg["pipeline"]
            cache_dir = models_dir()

            person_cfg = pipeline_cfg["person_detector"]
            p_repo = str(person_cfg["repo_id"])
            p_file = str(person_cfg["filename"])
            person_stage = StageModelStatus(
                repo_id=p_repo, filename=p_file, state="not_loaded"
            )
            person_err: str | None = None
            try:
                p_model, p_id_map, _p_canon = self._try_load_candidate(
                    p_repo, p_file, cache_dir
                )
                self._person_model = p_model
                self._person_id_to_role = p_id_map
                person_stage.state = "loaded"
            except (OSError, RuntimeError, ValueError, KeyError, ImportError) as exc:
                self._person_model = None
                self._person_id_to_role = {}
                person_stage.state = "unavailable"
                person_err = f"person_detector ({p_repo}/{p_file}): {exc}"

            ppe_candidates = pipeline_cfg["ppe_detector"]["candidates"]
            ppe_stage = StageModelStatus(state="not_loaded")
            ppe_errors: list[str] = []
            ppe_canon: dict[str, str] = {}
            is_fallback = False

            for candidate in ppe_candidates:
                repo_id = str(candidate["repo_id"])
                filename = str(candidate["filename"])
                try:
                    model, id_to_role, canonical_classes = self._try_load_candidate(
                        repo_id, filename, cache_dir
                    )
                    if not is_ppe_capable(canonical_classes):
                        ppe_errors.append(f"{repo_id}/{filename}: no PPE classes")
                        continue
                    self._ppe_model = model
                    self._ppe_id_to_role = id_to_role
                    ppe_canon = canonical_classes
                    ppe_stage = StageModelStatus(
                        repo_id=repo_id, filename=filename, state="loaded"
                    )
                    break
                except (OSError, RuntimeError, ValueError, KeyError, ImportError) as exc:
                    ppe_errors.append(f"{repo_id}/{filename}: {exc}")

            if ppe_stage.state != "loaded":
                fallback_cfg = vision_cfg.get("fallback_model")
                if fallback_cfg:
                    fb_repo = str(fallback_cfg["repo_id"])
                    fb_file = str(fallback_cfg["filename"])
                    try:
                        model, id_to_role, canonical_classes = self._try_load_candidate(
                            fb_repo, fb_file, cache_dir
                        )
                        self._ppe_model = model
                        self._ppe_id_to_role = id_to_role
                        ppe_canon = canonical_classes
                        ppe_stage = StageModelStatus(
                            repo_id=fb_repo, filename=fb_file, state="fallback"
                        )
                        is_fallback = True
                    except (OSError, RuntimeError, ValueError, KeyError, ImportError) as exc:
                        ppe_errors.append(f"{fb_repo}/{fb_file}: {exc}")
                        ppe_stage = StageModelStatus(
                            repo_id=fb_repo, filename=fb_file, state="unavailable"
                        )
                else:
                    ppe_stage.state = "unavailable"

            if ppe_stage.state == "unavailable" and person_stage.state == "unavailable":
                detail = "; ".join([d for d in [person_err, *ppe_errors] if d])
                self._status = VisionStatus(
                    state="unavailable",
                    repo_id=None,
                    filename=None,
                    is_fallback=False,
                    ppe_capable=False,
                    classes={},
                    message=(
                        "Both person_detector and ppe_detector stages failed to load. "
                        "Run POST /api/v1/vision/warmup, check internet access, and see README. "
                        f"Details: {detail}"
                    ),
                    pipeline=VisionPipelineStatus(
                        person_detector=person_stage, ppe_detector=ppe_stage
                    ),
                )
                self._write_metadata(self._status)
                return self._status.model_copy(deep=True)

            merged_classes = dict(ppe_canon)
            if person_stage.state == "loaded" and "person" not in merged_classes:
                merged_classes["person"] = "person"

            messages: list[str] = []
            if person_stage.state != "loaded":
                messages.append(
                    "Person detector unavailable; falling back to PPE model person class"
                )
            if is_fallback:
                messages.append("PPE model unavailable, using person-only fallback")
            elif ppe_stage.state == "unavailable":
                messages.append("PPE detector unavailable; running person-only stage")

            overall_state = (
                "fallback"
                if (is_fallback or ppe_stage.state == "unavailable")
                else "loaded"
            )
            self._status = VisionStatus(
                state=overall_state,
                repo_id=ppe_stage.repo_id or person_stage.repo_id,
                filename=ppe_stage.filename or person_stage.filename,
                is_fallback=is_fallback,
                ppe_capable=is_ppe_capable(ppe_canon),
                classes=merged_classes,
                message="; ".join(messages) if messages else None,
                pipeline=VisionPipelineStatus(
                    person_detector=person_stage, ppe_detector=ppe_stage
                ),
            )
            self._write_metadata(self._status)
            return self._status.model_copy(deep=True)
