from fastapi import APIRouter, Request

from backend.api.errors import AppError
from backend.core.models import SiteState
from backend.runtime import SiteRuntime

router = APIRouter()


@router.get("/scenarios")
async def list_scenarios(request: Request) -> list[dict[str, str]]:
    runtime: SiteRuntime = request.app.state.runtime
    return [
        {
            "name": s["name"],
            "label": s["label"],
            "description": s["description"],
        }
        for s in runtime.config["scenarios"]
    ]


@router.post("/scenarios/{name}/apply", response_model=SiteState)
async def apply_scenario(name: str, request: Request) -> SiteState:
    runtime: SiteRuntime = request.app.state.runtime
    scenario = next(
        (s for s in runtime.config["scenarios"] if s["name"] == name), None
    )
    if scenario is None:
        raise AppError("not_found", f"Scenario {name} not found", status=404)
    if scenario.get("reset", False):
        runtime.reset_site()
    return runtime.simulator.apply_scenario(name)
