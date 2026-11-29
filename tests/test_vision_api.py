import json
from copy import deepcopy
from pathlib import Path

import cv2
import numpy as np
from fastapi.testclient import TestClient

from backend.api.vision import get_vision_service
from backend.common.config import load_config
from backend.main import create_app
from backend.vision.models import RawDetection, VisionStatus
from backend.vision.service import VisionService


class FakeDetector:
    def __init__(self, detections: list[RawDetection]) -> None:
        self._detections = detections

    def detect(
        self, image_bgr: np.ndarray, conf: float, iou: float
    ) -> list[RawDetection]:
        return list(self._detections)


def _encode_image(ext: str, width: int = 320, height: int = 240) -> bytes:
    img = np.zeros((height, width, 3), dtype=np.uint8)
    ok, buf = cv2.imencode(ext, img)
    assert ok
    return buf.tobytes()


def test_vision_scan_png_jpeg_and_logging(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setenv("WSRMS_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("WSRMS_MODELS_DIR", str(tmp_path))
    app = create_app(start_loop=False)
    detections = [
        RawDetection(role="person", label="person", confidence=0.92, bbox=[0.2, 0.2, 0.4, 0.8]),
        RawDetection(role="no_helmet", label="no-hardhat", confidence=0.81, bbox=[0.25, 0.22, 0.35, 0.34]),
        RawDetection(role="no_vest", label="no-safety vest", confidence=0.77, bbox=[0.23, 0.38, 0.37, 0.58]),
    ]

    with TestClient(app) as client:
        runtime = app.state.runtime
        fake_svc = VisionService(
            config=runtime.config,
            model_store=runtime.vision_store,
            repository=runtime.repository,
            bus=runtime.bus,
            detector=FakeDetector(detections),
        )
        app.dependency_overrides[get_vision_service] = lambda: fake_svc

        png_bytes = _encode_image(".png")
        zones_json = json.dumps(
            [{"id": "z1", "name": "Zone 1", "points": [[0.1, 0.5], [0.5, 0.5], [0.5, 0.9], [0.1, 0.9]]}]
        )
        resp_png = client.post(
            "/api/v1/vision/scan",
            files={"image": ("site.png", png_bytes, "image/png")},
            data={"zones": zones_json, "conf": "0.4", "log_incidents": "true"},
        )
        assert resp_png.status_code == 200
        body = resp_png.json()
        assert body["image"] == {"width": 320, "height": 240}
        assert body["persons"][0]["helmet"] == "missing"
        assert body["persons"][0]["vest"] == "missing"
        assert body["persons"][0]["zone_ids"] == ["z1"]
        assert body["scene"]["score"] == 100
        assert body["scene"]["level"] == "CRITICAL"
        assert body["logged_incidents"] == 3

        jpg_bytes = _encode_image(".jpg")
        resp_jpg = client.post(
            "/api/v1/vision/scan",
            files={"image": ("site.jpg", jpg_bytes, "image/jpeg")},
            data={"zones": "[]", "log_incidents": "false"},
        )
        assert resp_jpg.status_code == 200
        assert resp_jpg.json()["logged_incidents"] == 0

        inc_resp = client.get("/api/v1/incidents?source=vision")
        assert inc_resp.status_code == 200
        assert inc_resp.json()["total"] == 3


def test_vision_incident_cap_and_validation_errors(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setenv("WSRMS_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("WSRMS_MODELS_DIR", str(tmp_path))
    app = create_app(start_loop=False)

    detections = [
        RawDetection(role="person", label="person", confidence=0.9, bbox=[0.1, 0.1, 0.3, 0.8]),
        RawDetection(role="no_helmet", label="no-hardhat", confidence=0.8, bbox=[0.15, 0.12, 0.25, 0.22]),
        RawDetection(role="no_vest", label="no-safety vest", confidence=0.8, bbox=[0.14, 0.30, 0.26, 0.50]),
    ]

    with TestClient(app) as client:
        runtime = app.state.runtime
        cfg = deepcopy(runtime.config)
        cfg["vision"]["max_incidents_per_scan"] = 1
        fake_svc = VisionService(
            config=cfg,
            model_store=runtime.vision_store,
            repository=runtime.repository,
            bus=runtime.bus,
            detector=FakeDetector(detections),
        )
        app.dependency_overrides[get_vision_service] = lambda: fake_svc

        png_bytes = _encode_image(".png")
        capped = client.post(
            "/api/v1/vision/scan",
            files={"image": ("site.png", png_bytes, "image/png")},
            data={"log_incidents": "true"},
        )
        assert capped.status_code == 200
        assert capped.json()["logged_incidents"] == 1

        bad_type = client.post(
            "/api/v1/vision/scan",
            files={"image": ("doc.txt", b"hello", "text/plain")},
        )
        assert bad_type.status_code == 415

        bad_decode = client.post(
            "/api/v1/vision/scan",
            files={"image": ("broken.png", b"not-a-png", "image/png")},
        )
        assert bad_decode.status_code == 415

        max_bytes = int(load_config()["api"]["max_upload_mb"]) * 1024 * 1024 + 1
        too_big = client.post(
            "/api/v1/vision/scan",
            files={"image": ("big.png", b"x" * max_bytes, "image/png")},
        )
        assert too_big.status_code == 413

        bad_zones = client.post(
            "/api/v1/vision/scan",
            files={"image": ("site.png", png_bytes, "image/png")},
            data={"zones": json.dumps([{"id": "z1", "name": "Z", "points": [[0.1, 0.1], [0.2, 0.2]]}])},
        )
        assert bad_zones.status_code == 422

        out_of_bounds_zone = client.post(
            "/api/v1/vision/scan",
            files={"image": ("site.png", png_bytes, "image/png")},
            data={"zones": json.dumps([{"id": "z1", "name": "Z", "points": [[0.1, 0.1], [1.5, 0.2], [0.3, 0.4]]}])},
        )
        assert out_of_bounds_zone.status_code == 422

        bad_conf = client.post(
            "/api/v1/vision/scan",
            files={"image": ("site.png", png_bytes, "image/png")},
            data={"conf": "2.5"},
        )
        assert bad_conf.status_code == 422


def test_vision_model_unavailable_returns_503(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setenv("WSRMS_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("WSRMS_MODELS_DIR", str(tmp_path))
    app = create_app(start_loop=False)

    with TestClient(app) as client:
        runtime = app.state.runtime
        monkeypatch.setattr(
            runtime.vision_store,
            "load",
            lambda: VisionStatus(
                state="unavailable",
                message="Vision model could not be loaded. Run warmup.",
            ),
        )
        png_bytes = _encode_image(".png")
        resp = client.post(
            "/api/v1/vision/scan",
            files={"image": ("site.png", png_bytes, "image/png")},
        )
        assert resp.status_code == 503
        assert resp.json()["error"]["code"] == "model_unavailable"
