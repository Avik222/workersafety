import time
from pathlib import Path

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from backend.common.config import load_config
from backend.main import create_app
from backend.vision.models import RawDetection
from backend.vision.video.episodes import (
    TrackFrameObservation,
    build_episodes_and_dwell,
)
from backend.vision.video.reader import (
    UnsupportedVideoError,
    VideoDurationExceededError,
    read_video_frames,
)
from backend.vision.video.smoothing import smooth_track_statuses
from backend.vision.video.tracker import IoUTracker


def _write_synthetic_video(
    path: Path,
    fps: float = 10.0,
    num_frames: int = 30,
    width: int = 160,
    height: int = 120,
) -> Path:
    fourcc = cv2.VideoWriter_fourcc(*"MJPG")
    writer = cv2.VideoWriter(str(path), fourcc, fps, (width, height))
    assert writer.isOpened()
    for idx in range(num_frames):
        frame = np.full((height, width, 3), 128, dtype=np.uint8)
        cv2.putText(
            frame,
            f"F{idx}",
            (10, 40),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.8,
            (255, 255, 255),
            2,
        )
        writer.write(frame)
    writer.release()
    return path


def test_reader_sampling_duration_and_cleanup(tmp_path: Path) -> None:
    vid = _write_synthetic_video(tmp_path / "sample.avi", fps=10.0, num_frames=30)
    meta, frames = read_video_frames(
        vid,
        sample_fps=2.0,
        max_sampled_frames=20,
        max_duration_s=10.0,
        delete_after=True,
    )
    assert meta.duration_s == pytest.approx(3.0, abs=0.2)
    assert meta.sampled_frames == len(frames) == 6
    assert [t for t, _ in frames] == [0.0, 0.5, 1.0, 1.5, 2.0, 2.5]
    assert not vid.exists()


def test_reader_rejects_unreadable_and_over_duration(tmp_path: Path) -> None:
    bad = tmp_path / "bad.mp4"
    bad.write_bytes(b"not a video")
    with pytest.raises(UnsupportedVideoError):
        read_video_frames(bad, sample_fps=2.0, max_sampled_frames=10, max_duration_s=10.0)
    assert not bad.exists()

    long_vid = _write_synthetic_video(tmp_path / "long.avi", fps=10.0, num_frames=50)
    with pytest.raises(VideoDurationExceededError):
        read_video_frames(long_vid, sample_fps=2.0, max_sampled_frames=10, max_duration_s=2.0)
    assert not long_vid.exists()


def test_tracker_ids_crossing_expiry_and_min_hits() -> None:
    tracker: IoUTracker[str] = IoUTracker(iou_threshold=0.3, max_age_frames=2, min_hits=2)

    out1 = tracker.update([([0.1, 0.1, 0.3, 0.5], "a"), ([0.6, 0.1, 0.8, 0.5], "b")])
    assert out1 == []

    out2 = tracker.update([([0.12, 0.1, 0.32, 0.5], "a"), ([0.58, 0.1, 0.78, 0.5], "b")])
    assert [(tid, p) for tid, p in out2] == [(1, "a"), (2, "b")]

    out3 = tracker.update([([0.56, 0.1, 0.76, 0.5], "b"), ([0.14, 0.1, 0.34, 0.5], "a")])
    assert {p: tid for tid, p in out3} == {"a": 1, "b": 2}

    tracker.update([([0.14, 0.1, 0.34, 0.5], "a")])
    tracker.update([([0.14, 0.1, 0.34, 0.5], "a")])
    tracker.update([([0.14, 0.1, 0.34, 0.5], "a")])

    out_reappear = tracker.update([([0.14, 0.1, 0.34, 0.5], "a"), ([0.56, 0.1, 0.76, 0.5], "b")])
    assert {p: tid for tid, p in out_reappear}["a"] == 1
    assert "b" not in {p: tid for tid, p in out_reappear}


def test_smoothing_flicker_persistence_and_unknown() -> None:
    flicker = ["worn", "worn", "missing", "worn", "worn"]
    assert smooth_track_statuses(flicker, window_frames=5, majority_ratio=0.6) == ["worn"] * 5

    persistent = ["worn", "worn", "missing", "missing", "missing", "missing"]
    smoothed = smooth_track_statuses(persistent, window_frames=3, majority_ratio=0.6)
    assert smoothed[-1] == "missing"

    all_unk = ["unknown"] * 4
    assert smooth_track_statuses(all_unk, window_frames=3, majority_ratio=0.6) == all_unk


def test_episodes_min_duration_gap_merge_and_dwell() -> None:
    obs = [
        TrackFrameObservation(
            t=0.0,
            helmet="missing",
            vest="worn",
            helmet_evidence="violation_class",
            vest_evidence="detected",
            zone_ids=["z1"],
            confidence=0.8,
        ),
        TrackFrameObservation(
            t=0.5,
            helmet="worn",
            vest="worn",
            helmet_evidence="detected",
            vest_evidence="detected",
            zone_ids=["z1"],
            confidence=0.8,
        ),
        TrackFrameObservation(
            t=1.0,
            helmet="missing",
            vest="worn",
            helmet_evidence="violation_class",
            vest_evidence="detected",
            zone_ids=[],
            confidence=0.9,
        ),
        TrackFrameObservation(
            t=1.5,
            helmet="missing",
            vest="worn",
            helmet_evidence="violation_class",
            vest_evidence="detected",
            zone_ids=[],
            confidence=0.85,
        ),
    ]
    events, dwell = build_episodes_and_dwell(
        track_id=1,
        observations=obs,
        sample_interval_s=0.5,
        min_duration_s=1.0,
        merge_gap_s=0.6,
    )
    assert dwell == {"z1": 1.0}
    assert len(events) == 2
    assert events[0].type == "in_danger_zone"
    assert events[0].start_t == 0.0 and events[0].end_t == 1.0
    assert events[1].type == "no_helmet"
    assert events[1].start_t == 0.0 and events[1].end_t == 2.0


class _FakePersonDetector:
    def detect(self, image_bgr: np.ndarray, conf: float, iou: float) -> list[RawDetection]:
        return [
            RawDetection(
                role="person",
                label="person",
                confidence=0.92,
                bbox=[0.2, 0.2, 0.4, 0.8],
            )
        ]


class _FakePpeDetector:
    def detect(self, image_bgr: np.ndarray, conf: float, iou: float) -> list[RawDetection]:
        return [
            RawDetection(
                role="no_helmet",
                label="no-helmet",
                confidence=0.88,
                bbox=[0.25, 0.2, 0.35, 0.3],
            ),
            RawDetection(
                role="vest",
                label="vest",
                confidence=0.86,
                bbox=[0.24, 0.35, 0.36, 0.55],
            ),
        ]


def _setup_fake_vision(app) -> None:
    runtime = app.state.runtime
    store = runtime.vision_store
    store._state = "loaded"
    store._ppe_capable = True
    store._classes = {
        "person": "person",
        "helmet": "helmet",
        "no_helmet": "no-helmet",
        "vest": "vest",
        "no_vest": "no-vest",
    }
    store.load = lambda: store.status()
    runtime.vision_service._custom_person_detector = _FakePersonDetector()
    runtime.vision_service._custom_ppe_detector = _FakePpeDetector()


def test_video_api_end_to_end_and_errors(tmp_path: Path) -> None:
    cfg = load_config()
    app = create_app(cfg)
    vid = _write_synthetic_video(tmp_path / "api_test.avi", fps=10.0, num_frames=20)

    with TestClient(app) as client:
        _setup_fake_vision(app)
        client.delete("/api/v1/incidents")

        with vid.open("rb") as f:
            resp = client.post(
                "/api/v1/vision/video",
                files={"video": ("api_test.avi", f, "video/mp4")},
                data={"zones": "[]", "log_incidents": "true"},
            )
        assert resp.status_code == 202
        job_id = resp.json()["job_id"]

        final_data = None
        for _ in range(40):
            poll = client.get(f"/api/v1/vision/video/{job_id}")
            assert poll.status_code == 200
            body = poll.json()
            if body["state"] in ("done", "failed", "cancelled"):
                final_data = body
                break
            time.sleep(0.05)

        assert final_data is not None
        assert final_data["state"] == "done", final_data["error"]
        res = final_data["result"]
        assert set(res.keys()) == {"video", "frames", "tracks", "events", "summary", "model", "timings"}
        assert res["summary"]["unique_persons"] == 1
        assert res["summary"]["violation_episodes"] >= 1

        inc_resp = client.get("/api/v1/incidents?source=vision")
        assert inc_resp.status_code == 200
        assert len(inc_resp.json()["items"]) == res["summary"]["violation_episodes"]

        with vid.open("rb") as f:
            c_resp = client.post(
                "/api/v1/vision/video",
                files={"video": ("api_test.avi", f, "video/mp4")},
                data={"zones": "[]"},
            )
        c_job_id = c_resp.json()["job_id"]
        del_resp = client.delete(f"/api/v1/vision/video/{c_job_id}")
        assert del_resp.status_code == 200
        assert del_resp.json()["ok"] is True

        assert client.get("/api/v1/vision/video/nonexistent").status_code == 404

        with vid.open("rb") as f:
            bad_type = client.post(
                "/api/v1/vision/video",
                files={"video": ("api_test.avi", f, "text/plain")},
            )
        assert bad_type.status_code == 415

        with vid.open("rb") as f:
            bad_zone = client.post(
                "/api/v1/vision/video",
                files={"video": ("api_test.avi", f, "video/mp4")},
                data={"zones": '[{"id":"z","name":"z","points":[[0,0],[1,1]]}]'},
            )
        assert bad_zone.status_code == 422

        long_vid = _write_synthetic_video(tmp_path / "too_long.avi", fps=10.0, num_frames=350)
        with long_vid.open("rb") as f:
            over_dur = client.post(
                "/api/v1/vision/video",
                files={"video": ("too_long.avi", f, "video/mp4")},
            )
        assert over_dur.status_code == 422
        assert "max_duration_s" in over_dur.json()["error"]["details"]
