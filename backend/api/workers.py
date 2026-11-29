from typing import Literal

from fastapi import APIRouter, Request
from pydantic import BaseModel

from backend.api.errors import AppError
from backend.common.constants import MOVE_MODES, WORKER_EVENT_TYPES
from backend.core.models import Worker
from backend.runtime import SiteRuntime

router = APIRouter()

MoveMode = Literal[*MOVE_MODES]
WorkerEventType = Literal[*WORKER_EVENT_TYPES]


class WorkerSensorsUpdate(BaseModel):
    heart_rate_bpm: int | None = None
    helmet_on: bool | None = None
    vest_on: bool | None = None


class WorkerMoveRequest(BaseModel):
    x: float
    z: float
    mode: MoveMode = "walk"


class WorkerEventRequest(BaseModel):
    type: WorkerEventType
    active: bool


@router.put("/workers/{worker_id}/sensors", response_model=Worker)
async def update_worker_sensors(
    worker_id: str, body: WorkerSensorsUpdate, request: Request
) -> Worker:
    runtime: SiteRuntime = request.app.state.runtime
    try:
        return runtime.simulator.set_sensors(
            worker_id, body.model_dump(exclude_none=True)
        )
    except KeyError as exc:
        raise AppError("not_found", f"Worker {worker_id} not found", status=404) from exc
    except ValueError as exc:
        raise AppError("validation_error", str(exc), status=422) from exc


@router.post("/workers/{worker_id}/move", response_model=Worker)
async def move_worker(
    worker_id: str, body: WorkerMoveRequest, request: Request
) -> Worker:
    runtime: SiteRuntime = request.app.state.runtime
    try:
        return runtime.simulator.move_worker(
            worker_id, body.x, body.z, mode=body.mode
        )
    except KeyError as exc:
        raise AppError("not_found", f"Worker {worker_id} not found", status=404) from exc
    except ValueError as exc:
        raise AppError("validation_error", str(exc), status=422) from exc


@router.post("/workers/{worker_id}/events", response_model=Worker)
async def trigger_worker_event(
    worker_id: str, body: WorkerEventRequest, request: Request
) -> Worker:
    runtime: SiteRuntime = request.app.state.runtime
    try:
        return runtime.simulator.trigger_event(
            worker_id, body.type, body.active
        )
    except KeyError as exc:
        raise AppError("not_found", f"Worker {worker_id} not found", status=404) from exc
    except ValueError as exc:
        raise AppError("validation_error", str(exc), status=422) from exc
