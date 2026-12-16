import asyncio
import os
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
    ConnectionCheckItem,
    ConnectionTestResponse,
    LanAdapter,
    MobileEventRequest,
    MobileEventResponse,
    MobileMeResponse,
    MobilePpeScanResponse,
    MobileSessionInfo,
    MobileTelemetryRequest,
    MobileWorkerListItem,
    PairingInfoResponse,
    PairingStepUpdate,
    PairRequest,
    PairResponse,
)
from backend.mobile.service import MobileService
from backend.mobile.sessions import SessionRecord
from backend.runtime import SiteRuntime
from backend.vision.service import UnsupportedImageError, VisionModelUnavailableError
from scripts.show_phone_url import get_usable_lan_adapters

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


@router.post("/mobile/pairing-step")
async def update_pairing_step(
    req: PairingStepUpdate,
    service: Annotated[MobileService, Depends(get_mobile_service)],
) -> dict[str, bool]:
    ok = service.pairing_manager.update_step(
        token=req.token,
        code=req.code,
        step=req.step,
        worker_id=req.worker_id,
    )
    return {"ok": ok}


@router.get("/mobile/connection-test", response_model=ConnectionTestResponse)
async def test_mobile_connection(
    service: Annotated[MobileService, Depends(get_mobile_service)],
) -> ConnectionTestResponse:
    cfg = service.config
    tunnel_env = str(cfg.get("mobile", {}).get("tunnel_url_env", "WORKER_SAFETY_TUNNEL_URL"))
    tunnel_url = os.environ.get(tunnel_env) or None
    sessions = service.session_store.list_sessions()
    online_sessions = [s for s in sessions if s.online]
    checks = [
        ConnectionCheckItem(
            name="server",
            ok=True,
            detail=f"FastAPI server is running on port {cfg['api']['port']}",
        ),
        ConnectionCheckItem(
            name="tunnel",
            ok=bool(tunnel_url),
            detail=f"Cloudflare tunnel active: {tunnel_url}" if tunnel_url else "Cloudflare tunnel not active (LAN mode)",
            fix=None if tunnel_url else "Run via run.ps1 / make run with cloudflared enabled for public HTTPS.",
        ),
        ConnectionCheckItem(
            name="websocket",
            ok=True,
            detail="WebSocket hub ready for supervisor and mobile streams",
        ),
        ConnectionCheckItem(
            name="phone",
            ok=len(online_sessions) > 0,
            detail=f"{len(online_sessions)} phone(s) connected" if online_sessions else "No phone currently connected",
            fix=None if online_sessions else "Click 'Connect phone', scan the QR code, and complete pairing on your phone.",
        ),
    ]
    return ConnectionTestResponse(ok=all(c.ok for c in checks), checks=checks)


@router.get("/mobile/pairing-info", response_model=PairingInfoResponse)
async def get_mobile_pairing_info(
    service: Annotated[MobileService, Depends(get_mobile_service)],
    url: str | None = None,
    refresh: bool = False,
) -> PairingInfoResponse:
    cfg = service.config
    port = int(cfg["api"]["port"])
    tunnel_env = str(cfg.get("mobile", {}).get("tunnel_url_env", "WORKER_SAFETY_TUNNEL_URL"))
    tunnel_url = os.environ.get(tunnel_env) or None
    raw_adapters = get_usable_lan_adapters(port=port)
    lan_adapters = [LanAdapter(**a) for a in raw_adapters]
    urls: list[str] = []
    if tunnel_url:
        urls.append(f"{tunnel_url}/worker.html")
    urls.extend(a.url for a in lan_adapters)
    if not urls:
        urls = [f"http://localhost:{port}/worker.html"]

    selected_url = url if (url and url in urls) else urls[0]
    challenge = service.pairing_manager.get_or_create_active(force_new=refresh)
    qr_target = f"{selected_url}?pair_token={challenge.pair_token}"

    qr = qrcode.QRCode(
        box_size=10,
        border=2,
        image_factory=qrcode.image.svg.SvgPathImage,
    )
    qr.add_data(qr_target)
    qr.make(fit=True)
    img = qr.make_image()
    buf = BytesIO()
    img.save(buf)
    qr_svg = buf.getvalue().decode("utf-8")
    firewall_cmd = (
        f'netsh advfirewall firewall add rule name="WorkerSafety {port}" '
        f"dir=in action=allow protocol=TCP localport={port} profile=any"
    )
    return PairingInfoResponse(
        urls=urls,
        tunnel_url=f"{tunnel_url}/worker.html" if tunnel_url else None,
        lan_adapters=lan_adapters,
        selected_url=selected_url,
        pair_token=challenge.pair_token,
        manual_code=challenge.manual_code,
        expires_in_s=service.pairing_manager.remaining_seconds(),
        step=challenge.step,
        step_worker_id=challenge.worker_id,
        firewall_command=firewall_cmd,
        pin_required=False,
        qr_svg=qr_svg,
    )
