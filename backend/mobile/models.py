from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field, field_serializer

from backend.core.models import PhoneInfo, RiskLevel, Worker, format_utc_z
from backend.vision.models import ScanResult

MobileAlertKind = Literal[
    "zone_warning",
    "risk_level",
    "help_acknowledged",
    "device",
    "broadcast",
]

MobileEventType = Literal[
    "fall_confirmed",
    "fall_cancelled",
    "sos",
    "sos_cancelled",
    "hazard_report",
    "ppe_check",
    "position",
    "ack_alert",
    "ack_broadcast",
]


class MobileWorkerListItem(BaseModel):
    id: str
    name: str
    phone_online: bool


class PairDeviceInfo(BaseModel):
    label: str | None = None
    user_agent: str | None = None


class PairRequest(BaseModel):
    worker_id: str
    pin: str
    device: PairDeviceInfo = Field(default_factory=PairDeviceInfo)


class PairWorkerInfo(BaseModel):
    id: str
    name: str


class PairResponse(BaseModel):
    token: str
    expires_at: datetime
    worker: PairWorkerInfo

    @field_serializer("expires_at")
    def _serialize_exp(self, value: datetime) -> str:
        return format_utc_z(value)


class MobileMotion(BaseModel):
    state: Literal["still", "walking", "unknown"] = "unknown"


class MobileTelemetryRequest(BaseModel):
    ts: datetime
    battery_pct: int | None = None
    charging: bool | None = None
    helmet_on: bool | None = None
    vest_on: bool | None = None
    heart_rate_bpm: float | None = None
    heart_rate_source: Literal["simulated", "manual"] | None = None
    motion: MobileMotion = Field(default_factory=MobileMotion)


class MobileEventRequest(BaseModel):
    client_id: str
    ts: datetime
    type: MobileEventType
    payload: dict[str, Any] = Field(default_factory=dict)


class MobileEventResponse(BaseModel):
    accepted: bool = True
    duplicate: bool = False
    incident_id: int | None = None


class MobilePpeScanResponse(BaseModel):
    scan: ScanResult
    helmet: Literal["worn", "missing", "unknown"]
    vest: Literal["worn", "missing", "unknown"]
    passed: bool
    message: str


class MobileAlert(BaseModel):
    id: str
    ts: datetime
    kind: MobileAlertKind
    severity: RiskLevel
    message: str
    requires_ack: bool
    acknowledged: bool = False

    @field_serializer("ts")
    def _serialize_ts(self, value: datetime) -> str:
        return format_utc_z(value)


class Broadcast(BaseModel):
    id: str
    ts: datetime
    message: str
    severity: RiskLevel
    target: Literal["all"] | list[str]
    requires_ack: bool
    acks: list[str] = Field(default_factory=list)

    @field_serializer("ts")
    def _serialize_ts(self, value: datetime) -> str:
        return format_utc_z(value)


class BroadcastCreateRequest(BaseModel):
    message: str
    severity: RiskLevel
    target: Literal["all"] | list[str]
    requires_ack: bool = False


class MobileMeResponse(BaseModel):
    worker: Worker
    phone: PhoneInfo
    active_alerts: list[MobileAlert]
    pending_broadcasts: list[Broadcast]


class MobileSessionInfo(PhoneInfo):
    worker_id: str


class PairingInfoResponse(BaseModel):
    urls: list[str]
    pin_required: bool = True
    qr_svg: str
