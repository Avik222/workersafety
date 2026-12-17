import asyncio
import json
import uuid
from pathlib import Path
from typing import Annotated, Any

from fastapi import APIRouter, Depends, File, Form, Request, UploadFile
from fastapi.responses import FileResponse

from backend.api.errors import AppError
from backend.common.paths import data_dir
from backend.runtime import SiteRuntime
from backend.vision.models import ScanResult, ScanZoneInput, VisionStatus
from backend.vision.service import (
    UnsupportedImageError,
    VisionModelUnavailableError,
    VisionService,
)
from backend.vision.video.models import VideoJobAccepted, VideoJobStatus
from backend.vision.video.reader import (
    UnsupportedVideoError,
    VideoDurationExceededError,
)
from backend.vision.video.service import VideoAnalysisService

router = APIRouter(prefix="/vision", tags=["vision"])


def get_vision_service(request: Request) -> VisionService:
    runtime: SiteRuntime = request.app.state.runtime
    return runtime.vision_service


def get_video_service(request: Request) -> VideoAnalysisService:
    runtime: SiteRuntime = request.app.state.runtime
    return runtime.video_service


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


def _parse_sample_fps(raw_fps: str | None, config: dict[str, Any]) -> float | None:
    if raw_fps is None or raw_fps == "":
        return None
    try:
        val = float(raw_fps)
    except ValueError as exc:
        raise AppError(
            "validation_error",
            "sample_fps must be a number",
            status=422,
            details={"field": "sample_fps"},
        ) from exc
    fps_range = config["video"]["sample_fps_range"]
    min_f = float(fps_range["min"])
    max_f = float(fps_range["max"])
    if not (min_f <= val <= max_f):
        raise AppError(
            "validation_error",
            f"sample_fps must be between {min_f} and {max_f}",
            status=422,
            details={"field": "sample_fps", "min": min_f, "max": max_f, "value": val},
        )
    return val


@router.post("/video", response_model=VideoJobAccepted, status_code=202)
async def submit_video_scan(
    service: Annotated[VideoAnalysisService, Depends(get_video_service)],
    video: Annotated[UploadFile, File(...)],
    zones: Annotated[str, Form()] = "[]",
    conf: Annotated[str | None, Form()] = None,
    sample_fps: Annotated[str | None, Form()] = None,
    log_incidents: Annotated[str, Form()] = "false",
) -> VideoJobAccepted:
    config = service.config
    video_cfg = config["video"]
    allowed_types = list(video_cfg["allowed_types"])
    if video.content_type not in allowed_types:
        raise AppError(
            "unsupported_media",
            f"Unsupported video content type: {video.content_type}",
            status=415,
            details={"allowed_types": allowed_types},
        )

    parsed_zones = _parse_zones(zones, config)
    parsed_conf = _parse_conf(conf, config)
    parsed_fps = _parse_sample_fps(sample_fps, config)
    parsed_log = _parse_bool(log_incidents)

    max_bytes = int(video_cfg["max_upload_mb"]) * 1024 * 1024
    temp_root = data_dir() / str(video_cfg["temp_dir"])
    temp_root.mkdir(parents=True, exist_ok=True)
    suffix = Path(video.filename or "upload.mp4").suffix or ".mp4"
    temp_path = temp_root / f"{uuid.uuid4().hex}{suffix}"

    total_bytes = 0
    chunk_size = 1024 * 1024
    try:
        with temp_path.open("wb") as handle:
            while True:
                chunk = await video.read(chunk_size)
                if not chunk:
                    break
                total_bytes += len(chunk)
                if total_bytes > max_bytes:
                    raise AppError(
                        "payload_too_large",
                        f"Video exceeds max upload size of {video_cfg['max_upload_mb']} MB",
                        status=413,
                        details={"max_bytes": max_bytes, "size_bytes": total_bytes},
                    )
                handle.write(chunk)
    except Exception:
        temp_path.unlink(missing_ok=True)
        raise

    try:
        job_id = await asyncio.to_thread(
            service.submit_video,
            temp_path,
            parsed_zones,
            parsed_conf,
            parsed_fps,
            parsed_log,
        )
    except UnsupportedVideoError as exc:
        raise AppError(
            "unsupported_media",
            str(exc),
            status=415,
            details={},
        ) from exc
    except VideoDurationExceededError as exc:
        raise AppError(
            "validation_error",
            str(exc),
            status=422,
            details={
                "field": "video",
                "duration_s": round(exc.duration_s, 3),
                "max_duration_s": exc.max_duration_s,
            },
        ) from exc
    except VisionModelUnavailableError as exc:
        raise AppError(
            "model_unavailable",
            str(exc),
            status=503,
            details={},
        ) from exc

    return VideoJobAccepted(job_id=job_id)


@router.get("/video/{job_id}", response_model=VideoJobStatus)
async def get_video_job(
    job_id: str,
    service: Annotated[VideoAnalysisService, Depends(get_video_service)],
) -> VideoJobStatus:
    status = service.job_store.get_status(job_id)
    if status is None:
        raise AppError(
            "not_found",
            f"Video job {job_id} not found",
            status=404,
            details={"job_id": job_id},
        )
    return status


@router.delete("/video/{job_id}")
async def cancel_video_job(
    job_id: str,
    service: Annotated[VideoAnalysisService, Depends(get_video_service)],
) -> dict[str, Any]:
    cancelled = service.job_store.cancel(job_id)
    if not cancelled:
        raise AppError(
            "not_found",
            f"Video job {job_id} not found",
            status=404,
            details={"job_id": job_id},
        )
    return {"ok": True, "job_id": job_id}


@router.get("/demo-clips")
async def list_demo_clips() -> list[dict[str, Any]]:
    manifest_path = data_dir() / "demo_clips" / "manifest.json"
    if not manifest_path.exists():
        return []
    return json.loads(manifest_path.read_text(encoding="utf-8"))


@router.get("/demo-clips/{clip_id}/video")
async def get_demo_clip_video(clip_id: str) -> FileResponse:
    video_path = data_dir() / "demo_clips" / f"{clip_id}.mp4"
    if not video_path.exists():
        raise AppError("not_found", f"Demo clip {clip_id} not found", status=404, details={})
    return FileResponse(video_path, media_type="video/mp4")


@router.get("/demo-clips/{clip_id}/result")
async def get_demo_clip_result(clip_id: str) -> dict[str, Any]:
    json_path = data_dir() / "demo_clips" / f"{clip_id}.json"
    if not json_path.exists():
        raise AppError("not_found", f"Demo clip {clip_id} not found", status=404, details={})
    return json.loads(json_path.read_text(encoding="utf-8"))
