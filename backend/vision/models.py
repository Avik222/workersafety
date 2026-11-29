from typing import Any

from pydantic import BaseModel, Field


class VisionStatus(BaseModel):
    state: str
    repo_id: str | None = None
    filename: str | None = None
    is_fallback: bool = False
    ppe_capable: bool = False
    classes: dict[str, str] = Field(default_factory=dict)
    message: str | None = None


class RawDetection(BaseModel):
    role: str
    label: str
    confidence: float
    bbox: list[float]


class ScanZoneInput(BaseModel):
    id: str
    name: str
    points: list[list[float]]


class ScanDetection(BaseModel):
    id: int
    role: str
    label: str
    confidence: float
    bbox: list[float]
    person_id: int | None = None


class ScanRisk(BaseModel):
    score: int
    level: str


class ScanPerson(BaseModel):
    id: int
    bbox: list[float]
    confidence: float
    helmet: str
    vest: str
    zone_ids: list[str]
    risk: ScanRisk


class ScanZoneResult(BaseModel):
    id: str
    name: str
    person_ids: list[int]
    risk: ScanRisk


class ScanScene(BaseModel):
    score: int
    level: str
    person_count: int
    violation_count: int


class ScanResult(BaseModel):
    image: dict[str, int]
    model: dict[str, Any]
    conf: float
    inference_ms: float
    detections: list[ScanDetection]
    persons: list[ScanPerson]
    zones: list[ScanZoneResult]
    violations: list[dict[str, Any]]
    scene: ScanScene
    logged_incidents: int
