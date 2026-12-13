import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import numpy as np

from backend.core.models import MqttMessage
from backend.core.risk import level_for
from backend.vision.models import ScanZoneInput
from backend.vision.service import VisionService
from backend.vision.video.episodes import (
    TrackFrameObservation,
    build_episodes_and_dwell,
)
from backend.vision.video.jobs import JobRecord, VideoJobStore
from backend.vision.video.models import (
    PersonRisk,
    VideoEvent,
    VideoFramePerson,
    VideoFrameResult,
    VideoPpeBox,
    VideoResult,
    VideoSummary,
    VideoTimings,
    VideoTrackSummary,
)
from backend.vision.video.reader import probe_video_metadata, read_video_frames
from backend.vision.video.smoothing import smooth_track_statuses
from backend.vision.video.tracker import IoUTracker


class VideoCancelledError(Exception):
    pass


class VideoAnalysisService:
    def __init__(
        self,
        vision_service: VisionService,
        job_store: VideoJobStore,
        config: dict[str, Any],
    ) -> None:
        self.vision_service = vision_service
        self.job_store = job_store
        self.config = config

    def submit_video(
        self,
        video_path: Path,
        zones: list[ScanZoneInput],
        conf: float | None,
        sample_fps: float | None,
        log_incidents: bool,
    ) -> str:
        self.vision_service._ensure_model_ready()
        video_cfg = self.config["video"]
        effective_fps = float(sample_fps if sample_fps is not None else video_cfg["sample_fps"])
        max_sampled = int(video_cfg["max_sampled_frames"])
        max_duration_s = float(video_cfg["max_duration_s"])

        try:
            meta = probe_video_metadata(video_path, effective_fps, max_sampled, max_duration_s)
        except Exception:
            video_path.unlink(missing_ok=True)
            raise

        def _run(record: JobRecord) -> VideoResult:
            return self._process_video(
                record=record,
                video_path=video_path,
                zones=zones,
                conf=conf,
                sample_fps=effective_fps,
                log_incidents=log_incidents,
            )

        return self.job_store.submit(meta.sampled_frames, _run)

    def _process_video(
        self,
        record: JobRecord,
        video_path: Path,
        zones: list[ScanZoneInput],
        conf: float | None,
        sample_fps: float,
        log_incidents: bool,
    ) -> VideoResult:
        t0 = time.perf_counter()
        video_cfg = self.config["video"]
        max_sampled = int(video_cfg["max_sampled_frames"])
        max_duration_s = float(video_cfg["max_duration_s"])
        tracker_cfg = video_cfg["tracker"]
        smoothing_cfg = video_cfg["smoothing"]
        episode_cfg = video_cfg["episode"]

        meta, frames = read_video_frames(
            video_path=video_path,
            sample_fps=sample_fps,
            max_sampled_frames=max_sampled,
            max_duration_s=max_duration_s,
            delete_after=True,
        )
        self.job_store.update_progress(record.job_id, 0, len(frames))

        max_age_frames = max(1, round(float(tracker_cfg["max_age_s"]) * sample_fps))
        tracker: IoUTracker[dict[str, Any]] = IoUTracker(
            iou_threshold=float(tracker_cfg["iou_threshold"]),
            max_age_frames=max_age_frames,
            min_hits=int(tracker_cfg["min_hits"]),
        )

        per_frame_ms: list[float] = []
        raw_frame_records: list[dict[str, Any]] = []
        track_history: dict[int, list[dict[str, Any]]] = {}
        last_model_status = self.vision_service.model_store.status()

        for idx, (t_sec, frame_bgr) in enumerate(frames):
            if record.cancel_event.is_set():
                raise VideoCancelledError("Video job cancelled")

            scan_res = self.vision_service.scan_bgr(
                frame_bgr,
                zones,
                conf=conf,
                log_incidents=False,
            )
            last_model_status = scan_res.model
            per_frame_ms.append(scan_res.inference_ms)

            detections_for_tracker: list[tuple[list[float], dict[str, Any]]] = [
                (
                    p.bbox,
                    {
                        "person": p,
                    },
                )
                for p in scan_res.persons
            ]
            tracked = tracker.update(detections_for_tracker)

            ppe_boxes = [
                VideoPpeBox(role=d.role, bbox=d.bbox, confidence=d.confidence)
                for d in scan_res.detections
                if d.role != "person"
            ]

            frame_entries: list[dict[str, Any]] = []
            for track_id, payload in tracked:
                person = payload["person"]
                entry = {
                    "t": t_sec,
                    "track_id": track_id,
                    "bbox": person.bbox,
                    "helmet": person.helmet,
                    "vest": person.vest,
                    "helmet_evidence": person.helmet_evidence,
                    "vest_evidence": person.vest_evidence,
                    "zone_ids": list(person.zone_ids),
                    "risk": person.risk,
                    "confidence": person.confidence,
                }
                frame_entries.append(entry)
                track_history.setdefault(track_id, []).append(entry)

            raw_frame_records.append(
                {
                    "t": t_sec,
                    "entries": frame_entries,
                    "ppe_boxes": ppe_boxes,
                    "scene_score": scan_res.scene.score,
                }
            )
            self.job_store.update_progress(record.job_id, idx + 1, len(frames))

        window_frames = int(smoothing_cfg["window_frames"])
        majority_ratio = float(smoothing_cfg["majority_ratio"])

        for track_id, entries in track_history.items():
            raw_helmets = [e["helmet"] for e in entries]
            raw_vests = [e["vest"] for e in entries]
            sm_helmets = smooth_track_statuses(raw_helmets, window_frames, majority_ratio)
            sm_vests = smooth_track_statuses(raw_vests, window_frames, majority_ratio)
            for entry, sh, sv in zip(entries, sm_helmets, sm_vests, strict=True):
                entry["helmet"] = sh
                entry["vest"] = sv

        frame_results: list[VideoFrameResult] = []
        scene_scores: list[int] = []
        for rec in raw_frame_records:
            scene_scores.append(int(rec["scene_score"]))
            persons_out = [
                VideoFramePerson(
                    track_id=e["track_id"],
                    bbox=e["bbox"],
                    helmet=e["helmet"],
                    vest=e["vest"],
                    helmet_evidence=e["helmet_evidence"],
                    vest_evidence=e["vest_evidence"],
                    zone_ids=e["zone_ids"],
                    risk=PersonRisk(score=e["risk"].score, level=e["risk"].level),
                )
                for e in rec["entries"]
            ]
            frame_results.append(
                VideoFrameResult(
                    t=rec["t"],
                    persons=persons_out,
                    ppe_boxes=rec["ppe_boxes"],
                )
            )

        sample_interval_s = 1.0 / sample_fps
        min_duration_s = float(episode_cfg["min_duration_s"])
        merge_gap_s = float(episode_cfg["merge_gap_s"])

        track_summaries: list[VideoTrackSummary] = []
        all_events: list[VideoEvent] = []
        total_zone_dwell_s = 0.0

        for track_id in sorted(track_history.keys()):
            entries = track_history[track_id]
            observations = [
                TrackFrameObservation(
                    t=e["t"],
                    helmet=e["helmet"],
                    vest=e["vest"],
                    helmet_evidence=e["helmet_evidence"],
                    vest_evidence=e["vest_evidence"],
                    zone_ids=e["zone_ids"],
                    confidence=e["confidence"],
                )
                for e in entries
            ]
            t_events, zone_dwell = build_episodes_and_dwell(
                track_id=track_id,
                observations=observations,
                sample_interval_s=sample_interval_s,
                min_duration_s=min_duration_s,
                merge_gap_s=merge_gap_s,
            )
            all_events.extend(t_events)
            total_zone_dwell_s += sum(zone_dwell.values())

            peak_score = max(int(e["risk"].score) for e in entries)
            level = level_for(peak_score, self.config)
            last_entry = entries[-1]
            track_summaries.append(
                VideoTrackSummary(
                    id=track_id,
                    first_t=entries[0]["t"],
                    last_t=last_entry["t"],
                    frames=len(entries),
                    helmet=last_entry["helmet"],
                    vest=last_entry["vest"],
                    helmet_evidence=last_entry["helmet_evidence"],
                    vest_evidence=last_entry["vest_evidence"],
                    zone_dwell_s=zone_dwell,
                    peak_score=peak_score,
                    level=level,
                )
            )

        all_events.sort(key=lambda e: (e.start_t, e.track_id, e.type))

        if log_incidents and all_events:
            self._log_episode_incidents(all_events, track_summaries)

        violations_by_type: dict[str, int] = {}
        for ev in all_events:
            violations_by_type[ev.type] = violations_by_type.get(ev.type, 0) + 1

        peak_scene_score = max(scene_scores) if scene_scores else 0
        mean_scene_score = round(sum(scene_scores) / len(scene_scores), 2) if scene_scores else 0.0
        p50_ms = round(float(np.percentile(per_frame_ms, 50)), 2) if per_frame_ms else 0.0
        total_s = round(time.perf_counter() - t0, 3)

        return VideoResult(
            video=meta,
            frames=frame_results,
            tracks=track_summaries,
            events=all_events,
            summary=VideoSummary(
                unique_persons=len(track_summaries),
                violation_episodes=len(all_events),
                violations_by_type=violations_by_type,
                peak_scene_score=peak_scene_score,
                total_zone_dwell_s=round(total_zone_dwell_s, 3),
                mean_scene_score=mean_scene_score,
            ),
            model=last_model_status,
            timings=VideoTimings(
                total_s=total_s,
                per_frame_ms_p50=p50_ms,
            ),
        )

    def _log_episode_incidents(
        self,
        events: list[VideoEvent],
        tracks: list[VideoTrackSummary],
    ) -> None:
        max_incidents = int(self.config["vision"]["max_incidents_per_scan"])
        site_id = self.config["simulation"]["site_id"]
        track_by_id = {t.id: t for t in tracks}

        for ev in events[:max_incidents]:
            track = track_by_id.get(ev.track_id)
            severity = track.level if track is not None else "MODERATE"
            score = track.peak_score if track is not None else 0
            inc_type = "zone_breach" if ev.type == "in_danger_zone" else "ppe_violation"
            message = (
                f"Video Track #{ev.track_id}: {ev.type} "
                f"({ev.start_t:.1f}s-{ev.end_t:.1f}s)"
            )
            inserted = self.vision_service.repository.insert(
                ts=datetime.now(UTC),
                incident_type=inc_type,
                severity=severity,
                source="vision",
                message=message,
                worker_id=None,
                zone_id=ev.zone_id,
                score=score,
                details={
                    "track_id": ev.track_id,
                    "violation": ev.type,
                    "start_t": ev.start_t,
                    "end_t": ev.end_t,
                    "evidence": ev.evidence,
                    "confidence": ev.confidence,
                },
                acknowledged=False,
                alert_latency_ms=None,
            )
            alert_mqtt = MqttMessage(
                topic=f"site/{site_id}/alerts",
                qos=0,
                ts=inserted.ts,
                payload=inserted.model_dump(mode="json"),
            )
            self.vision_service.bus.publish(
                {"type": "mqtt", "data": alert_mqtt.model_dump(mode="json")}
            )
            self.vision_service.bus.publish(
                {"type": "incident", "data": inserted.model_dump(mode="json")}
            )
