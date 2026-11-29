import asyncio
import json
from typing import Annotated, Any

from fastapi import APIRouter, Depends, File, Form, Request, UploadFile

from backend.api.errors import AppError
from backend.runtime import SiteRuntime
from backend.vision.models import ScanResult, ScanZoneInput, VisionStatus
from backend.vision.service import (
    UnsupportedImageError,
    VisionModelUnavailableError,
    VisionService,
)

router = APIRouter(prefix="/vision", tags=["vision"])


def get_vision_service(request: Request) -> VisionService:
    runtime: SiteRuntime = request.app.state.runtime
    return runtime.vision_service


def _parse_zones(raw_zones: str, config: dict[str, Any]) -> list[ScanZoneInput]:
    try:
        parsed = json.loads(raw_zones)
    except json.JSONDecodeError as exc:
        raise AppError(
            "validation_error",
            "zones must be valid JSON",
            status=422,
            details={"field": "zones", "reason": str(exc)},
        ) from exc

    if not isinstance(parsed, list):
        raise AppError(
            "validation_error",
            "zones must be a JSON array",
            status=422,
            details={"field": "zones"},
        )

    vision_cfg = config["vision"]
    max_zones = int(vision_cfg["max_zones"])
    max_points = int(vision_cfg["max_points_per_zone"])
    if len(parsed) > max_zones:
        raise AppError(
            "validation_error",
            f"Too many zones (max {max_zones})",
            status=422,
            details={"field": "zones", "max_zones": max_zones, "count": len(parsed)},
        )

    zones: list[ScanZoneInput] = []
    for idx, item in enumerate(parsed):
        if not isinstance(item, dict):
            raise AppError(
                "validation_error",
                "Each zone must be an object",
                status=422,
                details={"field": "zones", "index": idx},
            )
        zone_id = item.get("id")
        zone_name = item.get("name")
        points = item.get("points")
        if not isinstance(zone_id, str) or not zone_id:
            raise AppError(
                "validation_error",
                "Zone id must be a non-empty string",
                status=422,
                details={"field": "zones", "index": idx},
            )
        if not isinstance(zone_name, str) or not zone_name:
            raise AppError(
                "validation_error",
                "Zone name must be a non-empty string",
                status=422,
                details={"field": "zones", "index": idx},
            )
        if not isinstance(points, list) or len(points) < 3 or len(points) > max_points:
            raise AppError(
                "validation_error",
                f"Zone points must contain between 3 and {max_points} coordinates",
                status=422,
                details={
                    "field": "zones",
                    "index": idx,
                    "min_points": 3,
                    "max_points": max_points,
                },
            )
        clean_points: list[list[float]] = []
        for pt_idx, pt in enumerate(points):
            if not isinstance(pt, list | tuple) or len(pt) != 2:
                raise AppError(
                    "validation_error",
                    "Each zone point must be [x, y]",
                    status=422,
                    details={"field": "zones", "index": idx, "point_index": pt_idx},
                )
            try:
                px = float(pt[0])
                py = float(pt[1])
            except (TypeError, ValueError) as exc:
                raise AppError(
                    "validation_error",
                    "Zone coordinates must be numbers",
                    status=422,
                    details={"field": "zones", "index": idx, "point_index": pt_idx},
                ) from exc
            if not (0.0 <= px <= 1.0 and 0.0 <= py <= 1.0):
                raise AppError(
                    "validation_error",
                    "Zone coordinates must be normalized within 0..1",
                    status=422,
                    details={
                        "field": "zones",
                        "index": idx,
                        "point_index": pt_idx,
                        "point": [px, py],
                    },
                )
            clean_points.append([px, py])
        zones.append(ScanZoneInput(id=zone_id, name=zone_name, points=clean_points))
    return zones


def _parse_conf(raw_conf: str | None, config: dict[str, Any]) -> float | None:
    if raw_conf is None or raw_conf == "":
        return None
    try:
        val = float(raw_conf)
    except ValueError as exc:
        raise AppError(
            "validation_error",
            "conf must be a number",
            status=422,
            details={"field": "conf"},
        ) from exc
    conf_range = config["vision"]["conf_range"]
    min_c = float(conf_range["min"])
    max_c = float(conf_range["max"])
    if not (min_c <= val <= max_c):
        raise AppError(
            "validation_error",
            f"conf must be between {min_c} and {max_c}",
            status=422,
            details={"field": "conf", "min": min_c, "max": max_c, "value": val},
        )
    return val


def _parse_bool(raw_val: str) -> bool:
    norm = raw_val.strip().lower()
    if norm in ("true", "1", "yes"):
        return True
    if norm in ("false", "0", "no", ""):
        return False
    raise AppError(
        "validation_error",
        "log_incidents must be true or false",
        status=422,
        details={"field": "log_incidents"},
    )


@router.get("/status", response_model=VisionStatus)
async def get_vision_status(
    service: Annotated[VisionService, Depends(get_vision_service)],
) -> VisionStatus:
    return service.model_store.status()


@router.post("/warmup", response_model=VisionStatus)
async def warmup_vision_model(
    service: Annotated[VisionService, Depends(get_vision_service)],
) -> VisionStatus:
    return await asyncio.to_thread(service.model_store.load)


@router.post("/scan", response_model=ScanResult)
async def scan_image(
    service: Annotated[VisionService, Depends(get_vision_service)],
    image: Annotated[UploadFile, File(...)],
    zones: Annotated[str, Form()] = "[]",
    conf: Annotated[str | None, Form()] = None,
    log_incidents: Annotated[str, Form()] = "false",
) -> ScanResult:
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

    parsed_zones = _parse_zones(zones, config)
    parsed_conf = _parse_conf(conf, config)
    parsed_log = _parse_bool(log_incidents)

    try:
        return await asyncio.to_thread(
            service.scan,
            image_bytes,
            parsed_zones,
            parsed_conf,
            parsed_log,
        )
    except UnsupportedImageError as exc:
        raise AppError(
            "unsupported_media",
            str(exc),
            status=415,
            details={},
        ) from exc
    except VisionModelUnavailableError as exc:
        raise AppError(
            "model_unavailable",
            str(exc),
            status=503,
            details={},
        ) from exc
