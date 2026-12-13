from datetime import UTC, datetime
from typing import Any, Literal

from pydantic import BaseModel, field_serializer

from backend.common.constants import (
    COMPONENT_NAMES,
    INCIDENT_SOURCES,
    INCIDENT_TYPES,
    RISK_LEVELS,
    ZONE_TYPES,
)

RiskLevel = Literal[*RISK_LEVELS]
ZoneType = Literal[*ZONE_TYPES]
IncidentType = Literal[*INCIDENT_TYPES]
IncidentSource = Literal[*INCIDENT_SOURCES]
ComponentName = Literal[*COMPONENT_NAMES]


def format_utc_z(value: datetime) -> str:
    return value.astimezone(UTC).isoformat().replace("+00:00", "Z")


class Position(BaseModel):
    x: float
    z: float


class Environment(BaseModel):
    gas_ppm: float
    heat_c: float
    noise_db: float


class Sensors(BaseModel):
    heart_rate_bpm: int
    gas_ppm: float
    heat_c: float
    noise_db: float
    fall_detected: bool
    sos_pressed: bool
    helmet_on: bool
    vest_on: bool


class RiskBreakdown(BaseModel):
    score: int
    level: RiskLevel
    components: dict[ComponentName, float]
    ml_probability: float | None = None


class PhoneInfo(BaseModel):
    online: bool
    battery_pct: int | None = None
    charging: bool | None = None
    last_seen: datetime | None = None
    motion_state: Literal["still", "walking", "unknown"] = "unknown"
    paired_at: datetime | None = None
    device_label: str | None = None

    @field_serializer("last_seen", "paired_at")
    def _serialize_dt(self, value: datetime | None) -> str | None:
        if value is None:
            return None
        return format_utc_z(value)


class Worker(BaseModel):
    id: str
    name: str
    position: Position
    target: Position | None = None
    zone_id: str | None = None
    sensors: Sensors
    risk: RiskBreakdown
    active_alerts: list[IncidentType]
    phone: PhoneInfo | None = None


class ZoneRisk(BaseModel):
    score: int
    level: RiskLevel


class ZoneState(BaseModel):
    id: str
    name: str
    type: ZoneType
    center: Position
    radius: float
    risk: ZoneRisk
    occupants: list[str]
    environment: Environment


class SiteSummary(BaseModel):
    peak_worker_score: int
    shift_score: float
    level: RiskLevel
    workers_at_risk: int


class SiteState(BaseModel):
    ts: datetime
    tick: int
    scenario: str | None = None
    environment: Environment
    workers: list[Worker]
    zones: list[ZoneState]
    site: SiteSummary

    @field_serializer("ts")
    def serialize_ts(self, value: datetime) -> str:
        return format_utc_z(value)


class MqttMessage(BaseModel):
    topic: str
    qos: int = 0
    ts: datetime
    payload: dict[str, Any]

    @field_serializer("ts")
    def serialize_ts(self, value: datetime) -> str:
        return format_utc_z(value)


class Incident(BaseModel):
    id: int
    ts: datetime
    type: IncidentType
    severity: RiskLevel
    source: IncidentSource
    worker_id: str | None = None
    zone_id: str | None = None
    score: int | None = None
    message: str
    details: dict[str, Any]
    acknowledged: bool = False
    alert_latency_ms: float | None = None

    @field_serializer("ts")
    def serialize_ts(self, value: datetime) -> str:
        return format_utc_z(value)
