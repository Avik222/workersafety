from dataclasses import dataclass
from typing import Any

import numpy as np

from backend.vision.hivis import compute_hivis_ratio
from backend.vision.models import RawDetection


@dataclass
class AssociatedPerson:
    person_id: int
    detection: RawDetection
    helmet_status: str
    helmet_evidence: str
    vest_status: str
    vest_evidence: str
    helmet_confidence: float | None
    vest_confidence: float | None


def containment_fraction(inner: list[float], outer: list[float]) -> float:
    ix1, iy1, ix2, iy2 = inner
    ox1, oy1, ox2, oy2 = outer
    inner_area = max(0.0, ix2 - ix1) * max(0.0, iy2 - iy1)
    if inner_area <= 0.0:
        return 0.0
    inter_x1 = max(ix1, ox1)
    inter_y1 = max(iy1, oy1)
    inter_x2 = min(ix2, ox2)
    inter_y2 = min(iy2, oy2)
    inter_area = max(0.0, inter_x2 - inter_x1) * max(0.0, inter_y2 - inter_y1)
    return inter_area / inner_area


def _is_in_vertical_band(
    ppe_box: list[float],
    person_box: list[float],
    role: str,
    helmet_top_fraction: float,
    vest_y_range: list[float],
) -> bool:
    p_y1, p_y2 = person_box[1], person_box[3]
    p_h = p_y2 - p_y1
    if p_h <= 0.0:
        return False
    cy = (ppe_box[1] + ppe_box[3]) / 2.0
    rel_y = (cy - p_y1) / p_h
    if role in ("helmet", "no_helmet"):
        return 0.0 <= rel_y <= helmet_top_fraction
    if role in ("vest", "no_vest"):
        return float(vest_y_range[0]) <= rel_y <= float(vest_y_range[1])
    return False


def _resolve_helmet_status(
    positive_confs: list[float],
    negative_confs: list[float],
    has_positive_class: bool,
    has_negative_class: bool,
    infer_missing: bool,
    ppe_capable: bool,
    person_height: float,
    person_conf: float,
    head_check_cfg: dict[str, Any] | None,
    inferred_factor: float,
) -> tuple[str, str, float | None]:
    if not ppe_capable:
        return "unknown", "none", None

    best_pos = max(positive_confs) if positive_confs else None
    best_neg = max(negative_confs) if negative_confs else None

    if best_pos is not None and (best_neg is None or best_pos >= best_neg):
        return "worn", "detected", best_pos
    if best_neg is not None:
        return "missing", "violation_class", best_neg

    head_ok = True
    if head_check_cfg is not None and (
        not bool(head_check_cfg.get("enabled", True))
        or person_height < float(head_check_cfg.get("min_person_height_fraction", 0.0))
    ):
        head_ok = False

    if head_ok and not has_negative_class and infer_missing and has_positive_class:
        return "missing", "inferred_absence", round(person_conf * inferred_factor, 4)
    return "unknown", "none", None


def _resolve_vest_status(
    positive_confs: list[float],
    negative_confs: list[float],
    has_positive_class: bool,
    has_negative_class: bool,
    infer_missing: bool,
    ppe_capable: bool,
    person_bbox: list[float],
    person_conf: float,
    image_bgr: np.ndarray | None,
    hivis_cfg: dict[str, Any] | None,
    inferred_factor: float,
) -> tuple[str, str, float | None]:
    best_pos = max(positive_confs) if positive_confs else None
    best_neg = max(negative_confs) if negative_confs else None

    if ppe_capable:
        if best_pos is not None and (best_neg is None or best_pos >= best_neg):
            return "worn", "detected", best_pos
        if best_neg is not None:
            return "missing", "violation_class", best_neg

    if (
        hivis_cfg is not None
        and bool(hivis_cfg.get("enabled", False))
        and image_bgr is not None
    ):
        ratio = compute_hivis_ratio(
            image_bgr,
            person_bbox,
            list(hivis_cfg["torso_y_range"]),
            list(hivis_cfg["hsv_ranges"]),
        )
        if ratio >= float(hivis_cfg["min_ratio"]):
            return "worn", "color_heuristic", round(person_conf * inferred_factor, 4)

    if not ppe_capable:
        return "unknown", "none", None

    if not has_negative_class and infer_missing and has_positive_class:
        return "missing", "inferred_absence", round(person_conf * inferred_factor, 4)
    return "unknown", "none", None


def associate_detections(
    detections: list[RawDetection],
    available_roles: set[str],
    ppe_capable: bool,
    association_cfg: dict[str, Any],
    image_bgr: np.ndarray | None = None,
    hivis_cfg: dict[str, Any] | None = None,
    head_check_cfg: dict[str, Any] | None = None,
    inferred_confidence_factor: float = 0.65,
) -> tuple[list[AssociatedPerson], list[int | None]]:
    min_containment = float(association_cfg["min_containment"])
    helmet_top_fraction = float(association_cfg["helmet_top_fraction"])
    vest_y_range = list(association_cfg["vest_y_range"])
    infer_missing = bool(association_cfg["infer_missing_when_no_violation_class"])

    person_indices: list[int] = [
        idx for idx, det in enumerate(detections) if det.role == "person"
    ]
    assigned_person_for_det: list[int | None] = [None] * len(detections)

    for p_id, det_idx in enumerate(person_indices):
        assigned_person_for_det[det_idx] = p_id

    ppe_roles = {"helmet", "no_helmet", "vest", "no_vest"}
    per_person_confs: dict[int, dict[str, list[float]]] = {
        p_id: {"helmet": [], "no_helmet": [], "vest": [], "no_vest": []}
        for p_id in range(len(person_indices))
    }

    for det_idx, det in enumerate(detections):
        if det.role not in ppe_roles:
            continue
        best_pid: int | None = None
        best_containment = min_containment
        for p_id, p_det_idx in enumerate(person_indices):
            p_box = detections[p_det_idx].bbox
            if not _is_in_vertical_band(
                det.bbox, p_box, det.role, helmet_top_fraction, vest_y_range
            ):
                continue
            frac = containment_fraction(det.bbox, p_box)
            if frac >= best_containment and (
                best_pid is None or frac > best_containment
            ):
                best_containment = frac
                best_pid = p_id
        if best_pid is not None:
            assigned_person_for_det[det_idx] = best_pid
            per_person_confs[best_pid][det.role].append(det.confidence)

    persons: list[AssociatedPerson] = []
    for p_id, p_det_idx in enumerate(person_indices):
        p_det = detections[p_det_idx]
        p_height = max(0.0, p_det.bbox[3] - p_det.bbox[1])
        confs = per_person_confs[p_id]
        helmet_status, helmet_evidence, helmet_conf = _resolve_helmet_status(
            confs["helmet"],
            confs["no_helmet"],
            has_positive_class="helmet" in available_roles,
            has_negative_class="no_helmet" in available_roles,
            infer_missing=infer_missing,
            ppe_capable=ppe_capable,
            person_height=p_height,
            person_conf=p_det.confidence,
            head_check_cfg=head_check_cfg,
            inferred_factor=inferred_confidence_factor,
        )
        vest_status, vest_evidence, vest_conf = _resolve_vest_status(
            confs["vest"],
            confs["no_vest"],
            has_positive_class="vest" in available_roles,
            has_negative_class="no_vest" in available_roles,
            infer_missing=infer_missing,
            ppe_capable=ppe_capable,
            person_bbox=p_det.bbox,
            person_conf=p_det.confidence,
            image_bgr=image_bgr,
            hivis_cfg=hivis_cfg,
            inferred_factor=inferred_confidence_factor,
        )
        persons.append(
            AssociatedPerson(
                person_id=p_id,
                detection=p_det,
                helmet_status=helmet_status,
                helmet_evidence=helmet_evidence,
                vest_status=vest_status,
                vest_evidence=vest_evidence,
                helmet_confidence=helmet_conf,
                vest_confidence=vest_conf,
            )
        )

    return persons, assigned_person_for_det
