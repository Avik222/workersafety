from typing import Any

from backend.core.geometry import point_in_polygon
from backend.core.risk import level_for
from backend.vision.association import AssociatedPerson
from backend.vision.models import (
    ScanPerson,
    ScanRisk,
    ScanScene,
    ScanZoneInput,
    ScanZoneResult,
)


def score_person(
    helmet_status: str,
    vest_status: str,
    in_zone: bool,
    config: dict[str, Any],
) -> ScanRisk:
    pr_cfg = config["vision"]["person_risk"]
    unknown_factor = float(pr_cfg["unknown_factor"])
    total = 0.0

    if helmet_status == "missing":
        total += float(pr_cfg["no_helmet"])
    elif helmet_status == "unknown":
        total += float(pr_cfg["no_helmet"]) * unknown_factor

    if vest_status == "missing":
        total += float(pr_cfg["no_vest"])
    elif vest_status == "unknown":
        total += float(pr_cfg["no_vest"]) * unknown_factor

    if in_zone:
        total += float(pr_cfg["in_zone"])

    score = max(0, min(100, round(total)))
    return ScanRisk(score=score, level=level_for(score, config))


def score_scene(person_scores: list[int], config: dict[str, Any]) -> tuple[int, str]:
    if not person_scores:
        return 0, "LOW"
    agg = config["vision"]["scene_aggregation"]
    max_w = float(agg["max_weight"])
    mean_w = float(agg["mean_weight"])
    mean_score = sum(person_scores) / len(person_scores)
    score = max(0, min(100, round(max_w * max(person_scores) + mean_w * mean_score)))
    return score, level_for(score, config)


def build_scan_assessment(
    persons: list[AssociatedPerson],
    zones: list[ScanZoneInput],
    config: dict[str, Any],
) -> tuple[list[ScanPerson], list[ScanZoneResult], list[dict[str, Any]], ScanScene]:
    zone_occupants: dict[str, list[int]] = {z.id: [] for z in zones}
    scan_persons: list[ScanPerson] = []
    violations: list[dict[str, Any]] = []

    for person in persons:
        x1, _y1, x2, y2 = person.detection.bbox
        feet_x = (x1 + x2) / 2.0
        feet_y = y2
        in_zone_ids: list[str] = []
        for zone in zones:
            if point_in_polygon(feet_x, feet_y, zone.points):
                in_zone_ids.append(zone.id)
                zone_occupants[zone.id].append(person.person_id)

        risk = score_person(
            person.helmet_status,
            person.vest_status,
            bool(in_zone_ids),
            config,
        )

        scan_persons.append(
            ScanPerson(
                id=person.person_id,
                bbox=person.detection.bbox,
                confidence=person.detection.confidence,
                helmet=person.helmet_status,
                helmet_evidence=person.helmet_evidence,
                vest=person.vest_status,
                vest_evidence=person.vest_evidence,
                zone_ids=in_zone_ids,
                risk=risk,
            )
        )

        if person.helmet_status == "missing":
            violations.append(
                {
                    "person_id": person.person_id,
                    "type": "no_helmet",
                    "evidence": person.helmet_evidence,
                    "confidence": person.helmet_confidence
                    if person.helmet_confidence is not None
                    else person.detection.confidence,
                }
            )
        if person.vest_status == "missing":
            violations.append(
                {
                    "person_id": person.person_id,
                    "type": "no_vest",
                    "evidence": person.vest_evidence,
                    "confidence": person.vest_confidence
                    if person.vest_confidence is not None
                    else person.detection.confidence,
                }
            )
        for zid in in_zone_ids:
            violations.append(
                {
                    "person_id": person.person_id,
                    "type": "in_danger_zone",
                    "zone_id": zid,
                    "confidence": person.detection.confidence,
                }
            )

    person_risk_by_id = {p.id: p.risk for p in scan_persons}
    zone_results: list[ScanZoneResult] = []
    for zone in zones:
        pids = zone_occupants[zone.id]
        if pids:
            max_score = max(person_risk_by_id[pid].score for pid in pids)
            z_risk = ScanRisk(score=max_score, level=level_for(max_score, config))
        else:
            z_risk = ScanRisk(score=0, level="LOW")
        zone_results.append(
            ScanZoneResult(
                id=zone.id,
                name=zone.name,
                person_ids=pids,
                risk=z_risk,
            )
        )

    scene_score, scene_level = score_scene(
        [p.risk.score for p in scan_persons], config
    )
    scene = ScanScene(
        score=scene_score,
        level=scene_level,
        person_count=len(scan_persons),
        violation_count=len(violations),
    )
    return scan_persons, zone_results, violations, scene
