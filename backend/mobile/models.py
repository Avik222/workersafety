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
    pin: str = ""
    pair_token: str = ""
    code: str = ""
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


class LanAdapter(BaseModel):
    name: str
    ip: str
    url: str


class PairingStepUpdate(BaseModel):
    token: str = ""
    code: str = ""
    step: Literal["phone_opened", "worker_chosen", "connected"]
    worker_id: str | None = None


class PairingInfoResponse(BaseModel):
    urls: list[str]
    tunnel_url: str | None = None
    lan_adapters: list[LanAdapter] = Field(default_factory=list)
    selected_url: str
    pair_token: str
    manual_code: str
    expires_in_s: int
    step: Literal["waiting", "phone_opened", "worker_chosen", "connected"] = "waiting"
    step_worker_id: str | None = None
    firewall_command: str
    pin_required: bool = False
    qr_svg: str


class ConnectionCheckItem(BaseModel):
    name: str
    ok: bool
    detail: str
    fix: str | None = None


class ConnectionTestResponse(BaseModel):
    ok: bool
    checks: list[ConnectionCheckItem]
