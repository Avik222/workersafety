from typing import Any

from fastapi import APIRouter, Query, Request

from backend.api.errors import AppError
from backend.core.models import Incident, IncidentSource, IncidentType, RiskLevel
from backend.runtime import SiteRuntime

router = APIRouter()


@router.get("/incidents")
async def list_incidents(
    request: Request,
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    type: IncidentType | None = None,
    severity: RiskLevel | None = None,
    source: IncidentSource | None = None,
    acknowledged: bool | None = None,
) -> dict[str, Any]:
    runtime: SiteRuntime = request.app.state.runtime
    items, total = runtime.repository.list(
        limit=limit,
        offset=offset,
        incident_type=type,
        severity=severity,
        source=source,
        acknowledged=acknowledged,
    )
    return {"items": items, "total": total}


@router.post("/incidents/{incident_id}/acknowledge", response_model=Incident)
async def acknowledge_incident(incident_id: int, request: Request) -> Incident:
    runtime: SiteRuntime = request.app.state.runtime
    updated = runtime.repository.acknowledge(incident_id)
    if updated is None:
        raise AppError("not_found", f"Incident {incident_id} not found", status=404)
    runtime.publish_incident_update(updated)
    return updated


@router.delete("/incidents")
async def clear_incidents(request: Request) -> dict[str, int]:
    runtime: SiteRuntime = request.app.state.runtime
    deleted = runtime.repository.clear()
    return {"deleted": deleted}
