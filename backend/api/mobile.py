import asyncio
from io import BytesIO
from typing import Annotated

import qrcode
import qrcode.image.svg
from fastapi import APIRouter, Depends, File, Form, Header, Request, UploadFile

from backend.api.errors import AppError
from backend.api.vision import _parse_conf
from backend.mobile.models import (
    Broadcast,
    BroadcastCreateRequest,
    MobileEventRequest,
    MobileEventResponse,
    MobileMeResponse,
    MobilePpeScanResponse,
    MobileSessionInfo,
    MobileTelemetryRequest,
    MobileWorkerListItem,
    PairingInfoResponse,
    PairRequest,
    PairResponse,
)
from backend.mobile.service import MobileService
from backend.mobile.sessions import SessionRecord
from backend.runtime import SiteRuntime
from backend.vision.service import UnsupportedImageError, VisionModelUnavailableError
from scripts.show_phone_url import get_lan_ipv4_addresses

router = APIRouter(tags=["mobile"])


def get_mobile_service(request: Request) -> MobileService:
    runtime: SiteRuntime = request.app.state.runtime
    return runtime.mobile_service


def require_mobile_session(
    service: Annotated[MobileService, Depends(get_mobile_service)],
    authorization: Annotated[str | None, Header()] = None,
) -> SessionRecord:
    if not authorization or not authorization.startswith("Bearer "):
        raise AppError(
            "unauthorized",
            "Session ended, please pair again",
            status=401,
            details={},
        )
    token = authorization[len("Bearer ") :].strip()
    rec = service.session_store.verify(token)
    if rec is None:
        raise AppError(
            "unauthorized",
            "Session ended, please pair again",
            status=401,
            details={},
        )
    return rec


@router.get("/mobile/workers", response_model=list[MobileWorkerListItem])
async def list_mobile_workers(
    service: Annotated[MobileService, Depends(get_mobile_service)],
) -> list[MobileWorkerListItem]:
    return service.list_workers()


@router.post("/mobile/pair", response_model=PairResponse)
async def pair_mobile_worker(
    req: PairRequest,
    service: Annotated[MobileService, Depends(get_mobile_service)],
) -> PairResponse:
    return service.pair(req)


@router.post("/mobile/unpair")
async def unpair_mobile_worker(
    session: Annotated[SessionRecord, Depends(require_mobile_session)],
    service: Annotated[MobileService, Depends(get_mobile_service)],
) -> dict[str, bool]:
    service.unpair(session.worker_id)
    return {"ok": True}


@router.get("/mobile/me", response_model=MobileMeResponse)
async def get_mobile_me(
    session: Annotated[SessionRecord, Depends(require_mobile_session)],
    service: Annotated[MobileService, Depends(get_mobile_service)],
) -> MobileMeResponse:
    return service.get_me(session.worker_id)


@router.post("/mobile/telemetry")
async def post_mobile_telemetry(
    req: MobileTelemetryRequest,
    session: Annotated[SessionRecord, Depends(require_mobile_session)],
    service: Annotated[MobileService, Depends(get_mobile_service)],
) -> dict[str, bool]:
    service.ingest_telemetry(session.worker_id, req)
    return {"ok": True}


@router.post("/mobile/events", response_model=MobileEventResponse)
async def post_mobile_event(
    req: MobileEventRequest,
    session: Annotated[SessionRecord, Depends(require_mobile_session)],
    service: Annotated[MobileService, Depends(get_mobile_service)],
) -> MobileEventResponse:
    return service.ingest_event(session.worker_id, session.jti, req)


@router.post("/mobile/ppe-scan", response_model=MobilePpeScanResponse)
async def post_mobile_ppe_scan(
    session: Annotated[SessionRecord, Depends(require_mobile_session)],
    service: Annotated[MobileService, Depends(get_mobile_service)],
    image: Annotated[UploadFile, File(...)],
    conf: Annotated[str | None, Form()] = None,
) -> MobilePpeScanResponse:
    config = service.config
    allowed_types = list(config["vision"]["allowed_types"])
    if image.content_type not in allowed_types:
        raise AppError(
            "unsupported_media",
            f"Unsupported image content type: {image.content_type}",
            status=415,
            details={"allowed_types": allowed_types},
        )
    max_bytes = int(config["api"]["max_upload_mb"]) * 1024 * 1024
    image_bytes = await image.read()
    if len(image_bytes) > max_bytes:
        raise AppError(
            "payload_too_large",
            f"Image exceeds max upload size of {config['api']['max_upload_mb']} MB",
            status=413,
            details={"max_bytes": max_bytes, "size_bytes": len(image_bytes)},
        )
    parsed_conf = _parse_conf(conf, config)
    try:
        return await asyncio.to_thread(
            service.ppe_scan,
            session.worker_id,
            session.jti,
            image_bytes,
            parsed_conf,
        )
    except UnsupportedImageError as exc:
        raise AppError("unsupported_media", str(exc), status=415, details={}) from exc
    except VisionModelUnavailableError as exc:
        raise AppError("model_unavailable", str(exc), status=503, details={}) from exc


@router.get("/broadcasts", response_model=list[Broadcast])
async def list_broadcasts(
    service: Annotated[MobileService, Depends(get_mobile_service)],
) -> list[Broadcast]:
    return service.broadcast_store.list_all()


@router.post("/broadcasts", response_model=Broadcast)
async def create_broadcast(
    req: BroadcastCreateRequest,
    service: Annotated[MobileService, Depends(get_mobile_service)],
) -> Broadcast:
    return service.create_broadcast(req)


@router.get("/mobile/sessions", response_model=list[MobileSessionInfo])
async def list_mobile_sessions(
    service: Annotated[MobileService, Depends(get_mobile_service)],
) -> list[MobileSessionInfo]:
    return service.session_store.list_sessions()


@router.get("/mobile/pairing-info", response_model=PairingInfoResponse)
async def get_mobile_pairing_info() -> PairingInfoResponse:
    ips = get_lan_ipv4_addresses()
    urls = (
        [f"https://{ip}:5173/worker.html" for ip in ips]
        if ips
        else ["https://localhost:5173/worker.html"]
    )
    qr = qrcode.QRCode(
        box_size=10,
        border=2,
        image_factory=qrcode.image.svg.SvgPathImage,
    )
    qr.add_data(urls[0])
    qr.make(fit=True)
    img = qr.make_image()
    buf = BytesIO()
    img.save(buf)
    qr_svg = buf.getvalue().decode("utf-8")
    return PairingInfoResponse(urls=urls, pin_required=True, qr_svg=qr_svg)
