import json
from copy import deepcopy
from pathlib import Path

import cv2
import numpy as np
from fastapi.testclient import TestClient

from backend.api.vision import get_vision_service
from backend.common.config import load_config
from backend.core.bus import MessageBus
from backend.db.incidents import IncidentRepository
from backend.main import create_app
from backend.vision.association import associate_detections
from backend.vision.fusion import fuse_persons
from backend.vision.hivis import compute_hivis_ratio
from backend.vision.model_store import ModelStore
from backend.vision.models import RawDetection
from backend.vision.service import VisionService


class FakeStageDetector:
    def __init__(self, responses: list[list[RawDetection]]) -> None:
        self._responses = responses
        self.calls: list[dict[str, object]] = []

    def detect(
        self,
        image_bgr: np.ndarray,
        conf: float,
        iou: float,
        imgsz: int | None = None,
        augment: bool = False,
    ) -> list[RawDetection]:
        idx = min(len(self.calls), len(self._responses) - 1)
        self.calls.append({"conf": conf, "iou": iou, "imgsz": imgsz, "augment": augment})
        return list(self._responses[idx])


def _encode_png(img: np.ndarray) -> bytes:
    ok, buf = cv2.imencode(".png", img)
    assert ok
    return buf.tobytes()


def test_fusion_merges_and_deduplicates_persons() -> None:
    p_stage = [
        RawDetection(role="person", label="person", confidence=0.92, bbox=[0.1, 0.1, 0.3, 0.9]),
    ]
    ppe_stage = [
        RawDetection(role="person", label="person", confidence=0.85, bbox=[0.11, 0.11, 0.31, 0.89]),
        RawDetection(role="person", label="person", confidence=0.78, bbox=[0.6, 0.2, 0.8, 0.9]),
        RawDetection(role="helmet", label="helmet", confidence=0.80, bbox=[0.15, 0.12, 0.25, 0.22]),
    ]
    fused = fuse_persons(p_stage, ppe_stage, merge_iou=0.45)
    assert len(fused) == 2
    assert fused[0].confidence == 0.92
    assert fused[1].bbox == [0.6, 0.2, 0.8, 0.9]


def test_hivis_ratio_yellow_orange_and_grey() -> None:
    cfg = load_config()
    hivis_cfg = cfg["vision"]["hivis"]

    grey = np.full((200, 200, 3), 120, dtype=np.uint8)
    assert compute_hivis_ratio(grey, [0.2, 0.1, 0.8, 0.9], hivis_cfg["torso_y_range"], hivis_cfg["hsv_ranges"]) == 0.0

    yellow_img = grey.copy()
    cv2.rectangle(yellow_img, (50, 50), (150, 120), (0, 235, 210), -1)
    ratio_y = compute_hivis_ratio(yellow_img, [0.2, 0.1, 0.8, 0.9], hivis_cfg["torso_y_range"], hivis_cfg["hsv_ranges"])
    assert ratio_y >= hivis_cfg["min_ratio"]

    orange_img = grey.copy()
    cv2.rectangle(orange_img, (50, 50), (150, 120), (0, 130, 250), -1)
    ratio_o = compute_hivis_ratio(orange_img, [0.2, 0.1, 0.8, 0.9], hivis_cfg["torso_y_range"], hivis_cfg["hsv_ranges"])
    assert ratio_o >= hivis_cfg["min_ratio"]


def test_hivis_never_overrides_explicit_vest_or_novest() -> None:
    cfg = load_config()
    yellow = np.full((200, 200, 3), (0, 235, 210), dtype=np.uint8)
    dets = [
        RawDetection(role="person", label="person", confidence=0.9, bbox=[0.2, 0.1, 0.8, 0.9]),
        RawDetection(role="no_vest", label="no-vest", confidence=0.88, bbox=[0.3, 0.3, 0.7, 0.6]),
    ]
    persons, _ = associate_detections(
        dets,
        {"person", "helmet", "no_helmet", "vest", "no_vest"},
        ppe_capable=True,
        association_cfg=cfg["vision"]["association"],
        image_bgr=yellow,
        hivis_cfg=cfg["vision"]["hivis"],
        head_check_cfg=cfg["vision"]["head_check"],
    )
    assert persons[0].vest_status == "missing"
    assert persons[0].vest_evidence == "violation_class"


def test_observed_three_worker_failure_replay(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("WSRMS_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("WSRMS_MODELS_DIR", str(tmp_path))
    cfg = load_config()
    repo = IncidentRepository()
    repo.init()
    bus = MessageBus()
    store = ModelStore(cfg)

    img = np.full((300, 400, 3), 120, dtype=np.uint8)
    for x1 in (30, 160, 290):
        cv2.rectangle(img, (x1 + 10, 90), (x1 + 70, 175), (0, 235, 210), -1)

    person_det = FakeStageDetector(
        [
            [
                RawDetection(role="person", label="person", confidence=0.92, bbox=[0.075, 0.1, 0.275, 0.9]),
                RawDetection(role="person", label="person", confidence=0.91, bbox=[0.40, 0.1, 0.60, 0.9]),
                RawDetection(role="person", label="person", confidence=0.90, bbox=[0.725, 0.1, 0.925, 0.9]),
            ]
        ]
    )
    ppe_det = FakeStageDetector(
        [
            [
                RawDetection(role="helmet", label="helmet", confidence=0.72, bbox=[0.12, 0.12, 0.23, 0.24]),
                RawDetection(role="helmet", label="helmet", confidence=0.65, bbox=[0.77, 0.12, 0.88, 0.24]),
            ]
        ]
    )
    store._status = store.status().model_copy(
        update={
            "state": "loaded",
            "ppe_capable": True,
            "classes": {"person": "person", "helmet": "helmet", "vest": "vest"},
        }
    )

    svc = VisionService(
        config=cfg,
        model_store=store,
        repository=repo,
        bus=bus,
        person_detector=person_det,
        ppe_detector=ppe_det,
    )
    res = svc.scan(_encode_png(img), zones=[], log_incidents=False)

    assert len(res.persons) == 3
    assert res.timings.person_ms >= 0.0
    assert res.timings.ppe_ms >= 0.0
    assert res.timings.post_ms >= 0.0
    assert res.persons[0].helmet == "worn"
    assert res.persons[0].helmet_evidence == "detected"
    assert res.persons[1].helmet == "missing"
    assert res.persons[1].helmet_evidence == "inferred_absence"
    assert res.persons[2].helmet == "worn"
    assert res.persons[2].helmet_evidence == "detected"
    for p in res.persons:
        assert p.vest == "worn"
        assert p.vest_evidence == "color_heuristic"
    assert any(v["type"] == "no_helmet" and v["evidence"] == "inferred_absence" for v in res.violations)


def test_second_pass_triggers_for_small_person(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setenv("WSRMS_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("WSRMS_MODELS_DIR", str(tmp_path))
    cfg = deepcopy(load_config())
    cfg["vision"]["pipeline"]["second_pass"]["enabled"] = True
    cfg["vision"]["pipeline"]["second_pass"]["max_person_height_fraction"] = 0.25
    repo = IncidentRepository()
    repo.init()
    bus = MessageBus()
    store = ModelStore(cfg)

    person_det = FakeStageDetector(
        [
            [RawDetection(role="person", label="person", confidence=0.85, bbox=[0.4, 0.4, 0.5, 0.55])],
            [RawDetection(role="person", label="person", confidence=0.88, bbox=[0.4, 0.4, 0.5, 0.55])],
        ]
    )
    ppe_det = FakeStageDetector([[], []])
    svc = VisionService(
        config=cfg,
        model_store=store,
        repository=repo,
        bus=bus,
        person_detector=person_det,
        ppe_detector=ppe_det,
    )
    img = np.zeros((240, 320, 3), dtype=np.uint8)
    svc.scan(_encode_png(img), zones=[], log_incidents=False)

    assert len(person_det.calls) == 2
    assert person_det.calls[1]["imgsz"] == cfg["vision"]["pipeline"]["second_pass"]["imgsz"]


def test_person_detector_unavailable_falls_back_to_ppe_person(
    monkeypatch, tmp_path: Path
) -> None:
    monkeypatch.setenv("WSRMS_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("WSRMS_MODELS_DIR", str(tmp_path))
    cfg = load_config()
    store = ModelStore(cfg)

    class DummyModel:
        def __init__(self) -> None:
            self.names = {0: "person", 1: "helmet"}

    def fake_try_load(repo_id: str, filename: str, cache_dir: Path):
        if "yolov8s" in filename:
            raise OSError("person download failed")
        return DummyModel(), {0: "person", 1: "helmet"}, {"person": "person", "helmet": "helmet"}

    monkeypatch.setattr(store, "_try_load_candidate", fake_try_load)
    status = store.load()
    assert status.state == "loaded"
    assert status.pipeline.person_detector.state == "unavailable"
    assert status.pipeline.ppe_detector.state == "loaded"
    assert status.message is not None
    assert "Person detector unavailable" in status.message


def test_scan_contract_keys_and_analytics_vision_eval(
    monkeypatch, tmp_path: Path
) -> None:
    monkeypatch.setenv("WSRMS_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("WSRMS_MODELS_DIR", str(tmp_path))
    eval_payload = {
        "note": "Count-based proxies on hand-verified images, not mAP.",
        "verified_images": 2,
        "results": [
            {"model": "pipeline_v2", "imgsz": 640, "conf": 0.25, "metric": "persons", "recall_proxy": 1.0, "precision_proxy": 1.0, "mae": 0.0}
        ],
        "best": {"persons": {"model": "pipeline_v2"}},
    }
    (tmp_path / "vision_eval.json").write_text(json.dumps(eval_payload), encoding="utf-8")

    app = create_app(start_loop=False)
    with TestClient(app) as client:
        runtime = app.state.runtime
        svc = VisionService(
            config=runtime.config,
            model_store=runtime.vision_store,
            repository=runtime.repository,
            bus=runtime.bus,
            person_detector=FakeStageDetector([[]]),
            ppe_detector=FakeStageDetector([[]]),
        )
        app.dependency_overrides[get_vision_service] = lambda: svc

        img = np.zeros((200, 200, 3), dtype=np.uint8)
        scan_resp = client.post(
            "/api/v1/vision/scan",
            files={"image": ("s.png", _encode_png(img), "image/png")},
        )
        assert scan_resp.status_code == 200
        scan_body = scan_resp.json()
        assert set(scan_body["timings"].keys()) == {"person_ms", "ppe_ms", "post_ms"}

        bench_resp = client.get("/api/v1/analytics/benchmarks")
        assert bench_resp.status_code == 200
        bench = bench_resp.json()
        assert bench["vision_eval"] is not None
        assert bench["vision_eval"]["n_images"] == 2
        assert bench["vision_eval"]["kind"] == "count_proxy"
