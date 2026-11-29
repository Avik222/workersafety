from copy import deepcopy

from backend.common.config import load_config
from backend.vision.association import associate_detections
from backend.vision.model_store import build_role_map, is_ppe_capable
from backend.vision.models import RawDetection, ScanZoneInput
from backend.vision.scoring import build_scan_assessment, score_person, score_scene


def test_role_map_from_real_class_names() -> None:
    cfg = load_config()
    names = {
        0: "barricade",
        1: "dumpster",
        2: "excavators",
        3: "gloves",
        4: "hardhat",
        5: "mask",
        6: "no-hardhat",
        7: "no-mask",
        8: "no-safety vest",
        9: "person",
        10: "safety net",
        11: "safety shoes",
        12: "safety vest",
    }
    id_to_role, canonical = build_role_map(names, cfg["vision"]["class_aliases"])
    assert id_to_role[9] == "person"
    assert id_to_role[4] == "helmet"
    assert id_to_role[6] == "no_helmet"
    assert id_to_role[12] == "vest"
    assert id_to_role[8] == "no_vest"
    assert 0 not in id_to_role
    assert canonical == {
        "helmet": "hardhat",
        "no_helmet": "no-hardhat",
        "person": "person",
        "no_vest": "no-safety vest",
        "vest": "safety vest",
    }
    assert is_ppe_capable(canonical) is True
    assert is_ppe_capable({"person": "person"}) is False


def test_association_containment_and_overlap() -> None:
    cfg = load_config()
    assoc_cfg = cfg["vision"]["association"]
    detections = [
        RawDetection(role="person", label="person", confidence=0.95, bbox=[0.1, 0.1, 0.4, 0.9]),
        RawDetection(role="person", label="person", confidence=0.90, bbox=[0.35, 0.1, 0.65, 0.9]),
        RawDetection(role="helmet", label="hardhat", confidence=0.88, bbox=[0.18, 0.12, 0.28, 0.24]),
        RawDetection(role="helmet", label="hardhat", confidence=0.85, bbox=[0.80, 0.12, 0.90, 0.24]),
        RawDetection(role="vest", label="safety vest", confidence=0.82, bbox=[0.37, 0.30, 0.50, 0.55]),
        RawDetection(role="helmet", label="hardhat", confidence=0.70, bbox=[0.0, 0.12, 0.13, 0.24]),
    ]
    persons, assigned = associate_detections(
        detections,
        {"person", "helmet", "no_helmet", "vest", "no_vest"},
        ppe_capable=True,
        association_cfg=assoc_cfg,
    )
    assert len(persons) == 2
    assert assigned[2] == 0
    assert assigned[3] is None
    assert assigned[4] == 1
    assert assigned[5] is None
    assert persons[0].helmet_status == "worn"
    assert persons[0].vest_status == "unknown"
    assert persons[1].vest_status == "worn"


def test_status_combinations() -> None:
    cfg = load_config()
    assoc_cfg = deepcopy(cfg["vision"]["association"])
    person_only = [RawDetection(role="person", label="person", confidence=0.9, bbox=[0.2, 0.2, 0.5, 0.8])]

    p_explicit, _ = associate_detections(
        person_only + [RawDetection(role="no_helmet", label="no-hardhat", confidence=0.8, bbox=[0.28, 0.21, 0.40, 0.32])],
        {"person", "helmet", "no_helmet"},
        ppe_capable=True,
        association_cfg=assoc_cfg,
    )
    assert p_explicit[0].helmet_status == "missing"
    assert p_explicit[0].vest_status == "unknown"

    assoc_cfg["infer_missing_when_no_violation_class"] = True
    p_infer_on, _ = associate_detections(
        person_only,
        {"person", "helmet"},
        ppe_capable=True,
        association_cfg=assoc_cfg,
    )
    assert p_infer_on[0].helmet_status == "missing"

    assoc_cfg["infer_missing_when_no_violation_class"] = False
    p_infer_off, _ = associate_detections(
        person_only,
        {"person", "helmet"},
        ppe_capable=True,
        association_cfg=assoc_cfg,
    )
    assert p_infer_off[0].helmet_status == "unknown"

    p_non_ppe, _ = associate_detections(
        person_only,
        {"person"},
        ppe_capable=False,
        association_cfg=assoc_cfg,
    )
    assert p_non_ppe[0].helmet_status == "unknown"
    assert p_non_ppe[0].vest_status == "unknown"


def test_scoring_feet_in_polygon_and_scene_aggregation() -> None:
    cfg = load_config()
    r1 = score_person("missing", "worn", True, cfg)
    assert r1.score == 75
    assert r1.level == "HIGH"

    r_unknown = score_person("unknown", "unknown", False, cfg)
    assert r_unknown.score == 30

    assert score_scene([], cfg) == (0, "LOW")
    agg_score, agg_level = score_scene([75, 25], cfg)
    assert agg_score == 65
    assert agg_level == "HIGH"

    persons_assoc, _ = associate_detections(
        [RawDetection(role="person", label="person", confidence=0.91, bbox=[0.2, 0.2, 0.4, 0.8])],
        {"person", "helmet", "no_helmet", "vest", "no_vest"},
        ppe_capable=True,
        association_cfg=cfg["vision"]["association"],
    )
    zones = [
        ScanZoneInput(
            id="z1",
            name="Pit",
            points=[[0.1, 0.5], [0.5, 0.5], [0.5, 0.9], [0.1, 0.9]],
        )
    ]
    scan_persons, zone_results, violations, scene = build_scan_assessment(
        persons_assoc, zones, cfg
    )
    assert scan_persons[0].zone_ids == ["z1"]
    assert zone_results[0].person_ids == [0]
    assert len(violations) == 1
    assert violations[0]["type"] == "in_danger_zone"
    assert violations[0]["zone_id"] == "z1"
    assert scene.person_count == 1
