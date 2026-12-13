from typing import Any, Literal

from pydantic import BaseModel

PpeStatus = Literal["worn", "missing", "unknown"]
PpeEvidence = Literal[
    "detected",
    "violation_class",
    "color_heuristic",
    "inferred_absence",
    "none",
]
RiskLevel = Literal["LOW", "MODERATE", "HIGH", "CRITICAL"]


class PersonRisk(BaseModel):
    score: int
    level: RiskLevel

VideoJobState = Literal["queued", "running", "done", "failed", "cancelled"]
VideoEventType = Literal["no_helmet", "no_vest", "in_danger_zone"]


class VideoJobAccepted(BaseModel):
    job_id: str


class VideoJobProgress(BaseModel):
    processed_frames: int
    total_frames: int


class VideoMetadata(BaseModel):
    duration_s: float
    fps: float
    width: int
    height: int
    sample_fps: float
    sampled_frames: int


class VideoFramePerson(BaseModel):
    track_id: int
    bbox: list[float]
    helmet: PpeStatus
    vest: PpeStatus
    helmet_evidence: PpeEvidence
    vest_evidence: PpeEvidence
    zone_ids: list[str]
    risk: PersonRisk


class VideoPpeBox(BaseModel):
    role: str
    bbox: list[float]
    confidence: float


class VideoFrameResult(BaseModel):
    t: float
    persons: list[VideoFramePerson]
    ppe_boxes: list[VideoPpeBox]


class VideoTrackSummary(BaseModel):
    id: int
    first_t: float
    last_t: float
    frames: int
    helmet: PpeStatus
    vest: PpeStatus
    helmet_evidence: PpeEvidence
    vest_evidence: PpeEvidence
    zone_dwell_s: dict[str, float]
    peak_score: int
    level: RiskLevel


class VideoEvent(BaseModel):
    type: VideoEventType
    track_id: int
    start_t: float
    end_t: float
    zone_id: str | None = None
    confidence: float
    evidence: PpeEvidence | None = None


class VideoSummary(BaseModel):
    unique_persons: int
    violation_episodes: int
    violations_by_type: dict[str, int]
    peak_scene_score: int
    total_zone_dwell_s: float
    mean_scene_score: float


class VideoTimings(BaseModel):
    total_s: float
    per_frame_ms_p50: float


class VideoResult(BaseModel):
    video: VideoMetadata
    frames: list[VideoFrameResult]
    tracks: list[VideoTrackSummary]
    events: list[VideoEvent]
    summary: VideoSummary
    model: dict[str, Any]
    timings: VideoTimings


class VideoJobStatus(BaseModel):
    job_id: str
    state: VideoJobState
    progress: VideoJobProgress
    error: str | None = None
    result: VideoResult | None = None
