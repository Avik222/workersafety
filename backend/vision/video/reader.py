from pathlib import Path

import cv2
import numpy as np

from backend.vision.video.models import VideoMetadata


class UnsupportedVideoError(Exception):
    pass


class VideoDurationExceededError(Exception):
    def __init__(self, duration_s: float, max_duration_s: float) -> None:
        self.duration_s = duration_s
        self.max_duration_s = max_duration_s
        super().__init__(
            f"Video duration {duration_s:.2f}s exceeds max_duration_s {max_duration_s:.2f}s"
        )


def _extract_metadata(
    cap: cv2.VideoCapture,
    sample_fps: float,
    max_sampled_frames: int,
    max_duration_s: float,
) -> VideoMetadata:
    if not cap.isOpened():
        raise UnsupportedVideoError("Video file could not be opened")

    fps = float(cap.get(cv2.CAP_PROP_FPS) or 0.0)
    frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)

    if fps <= 0.0 or frame_count <= 0 or width <= 0 or height <= 0:
        raise UnsupportedVideoError("Video contains no readable frames")

    duration_s = frame_count / fps
    if duration_s > max_duration_s:
        raise VideoDurationExceededError(duration_s, max_duration_s)

    expected_samples = min(
        max_sampled_frames,
        max(1, int(duration_s * sample_fps) + (1 if (duration_s * sample_fps) % 1 > 1e-6 else 0)),
    )
    return VideoMetadata(
        duration_s=round(duration_s, 3),
        fps=round(fps, 3),
        width=width,
        height=height,
        sample_fps=sample_fps,
        sampled_frames=expected_samples,
    )


def probe_video_metadata(
    video_path: Path,
    sample_fps: float,
    max_sampled_frames: int,
    max_duration_s: float,
) -> VideoMetadata:
    cap = cv2.VideoCapture(str(video_path))
    try:
        return _extract_metadata(cap, sample_fps, max_sampled_frames, max_duration_s)
    finally:
        cap.release()


def read_video_frames(
    video_path: Path,
    sample_fps: float,
    max_sampled_frames: int,
    max_duration_s: float,
    delete_after: bool = True,
) -> tuple[VideoMetadata, list[tuple[float, np.ndarray]]]:
    cap = cv2.VideoCapture(str(video_path))
    try:
        meta = _extract_metadata(cap, sample_fps, max_sampled_frames, max_duration_s)
        frames: list[tuple[float, np.ndarray]] = []
        step_s = 1.0 / sample_fps
        t = 0.0
        while t < meta.duration_s and len(frames) < max_sampled_frames:
            cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000.0)
            ok, frame = cap.read()
            if not ok or frame is None:
                break
            frames.append((round(t, 3), frame))
            t += step_s

        if not frames:
            raise UnsupportedVideoError("Video contains no readable frames")

        final_meta = meta.model_copy(update={"sampled_frames": len(frames)})
        return final_meta, frames
    finally:
        cap.release()
        if delete_after and video_path.exists():
            video_path.unlink(missing_ok=True)
