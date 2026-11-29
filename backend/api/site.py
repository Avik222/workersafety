from fastapi import APIRouter, Request
from pydantic import BaseModel

from backend.api.errors import AppError
from backend.core.models import SiteState
from backend.runtime import SiteRuntime

router = APIRouter()


class EnvironmentUpdate(BaseModel):
    gas_ppm: float | None = None
    heat_c: float | None = None
    noise_db: float | None = None


@router.get("/site/state", response_model=SiteState)
async def get_site_state(request: Request) -> SiteState:
    runtime: SiteRuntime = request.app.state.runtime
    return runtime.simulator.snapshot()


@router.post("/site/reset", response_model=SiteState)
async def reset_site(request: Request) -> SiteState:
    runtime: SiteRuntime = request.app.state.runtime
    return runtime.reset_site()


@router.put("/site/environment", response_model=SiteState)
async def update_environment(
    body: EnvironmentUpdate, request: Request
) -> SiteState:
    runtime: SiteRuntime = request.app.state.runtime
    payload = body.model_dump(exclude_none=True)
    try:
        return runtime.simulator.set_environment(payload)
    except ValueError as exc:
        raise AppError("validation_error", str(exc), status=422) from exc
