from dataclasses import dataclass
from typing import Generic, TypeVar

T = TypeVar("T")


def _box_iou(box_a: list[float], box_b: list[float]) -> float:
    ax1, ay1, ax2, ay2 = box_a
    bx1, by1, bx2, by2 = box_b
    ix1 = max(ax1, bx1)
    iy1 = max(ay1, by1)
    ix2 = min(ax2, bx2)
    iy2 = min(ay2, by2)
    iw = max(0.0, ix2 - ix1)
    ih = max(0.0, iy2 - iy1)
    inter = iw * ih
    if inter <= 0.0:
        return 0.0
    area_a = max(0.0, ax2 - ax1) * max(0.0, ay2 - ay1)
    area_b = max(0.0, bx2 - bx1) * max(0.0, by2 - by1)
    union = area_a + area_b - inter
    if union <= 0.0:
        return 0.0
    return inter / union


@dataclass
class _TrackState:
    track_id: int
    bbox: list[float]
    hits: int = 1
    age: int = 0


class IoUTracker(Generic[T]):
    def __init__(
        self,
        iou_threshold: float,
        max_age_frames: int,
        min_hits: int,
    ) -> None:
        self.iou_threshold = iou_threshold
        self.max_age_frames = max(1, max_age_frames)
        self.min_hits = max(1, min_hits)
        self._next_id = 1
        self._tracks: list[_TrackState] = []

    def update(self, detections: list[tuple[list[float], T]]) -> list[tuple[int, T]]:
        candidates: list[tuple[float, int, int]] = []
        for t_idx, track in enumerate(self._tracks):
            for d_idx, (bbox, _) in enumerate(detections):
                iou = _box_iou(track.bbox, bbox)
                if iou >= self.iou_threshold:
                    candidates.append((iou, t_idx, d_idx))

        candidates.sort(key=lambda item: item[0], reverse=True)
        matched_tracks: set[int] = set()
        matched_dets: set[int] = set()
        det_to_track: dict[int, _TrackState] = {}

        for _, t_idx, d_idx in candidates:
            if t_idx in matched_tracks or d_idx in matched_dets:
                continue
            matched_tracks.add(t_idx)
            matched_dets.add(d_idx)
            track = self._tracks[t_idx]
            track.bbox = list(detections[d_idx][0])
            track.hits += 1
            track.age = 0
            det_to_track[d_idx] = track

        surviving: list[_TrackState] = []
        for t_idx, track in enumerate(self._tracks):
            if t_idx in matched_tracks:
                surviving.append(track)
            else:
                track.age += 1
                if track.age <= self.max_age_frames:
                    surviving.append(track)

        for d_idx, (bbox, _) in enumerate(detections):
            if d_idx not in matched_dets:
                new_track = _TrackState(
                    track_id=self._next_id,
                    bbox=list(bbox),
                    hits=1,
                    age=0,
                )
                self._next_id += 1
                surviving.append(new_track)
                det_to_track[d_idx] = new_track

        self._tracks = surviving
        results: list[tuple[int, T]] = []
        for d_idx, (_, payload) in enumerate(detections):
            track = det_to_track[d_idx]
            if track.hits >= self.min_hits:
                results.append((track.track_id, payload))
        return results
