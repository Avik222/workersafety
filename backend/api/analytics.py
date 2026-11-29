from typing import Any

from fastapi import APIRouter, Request

from backend.core.analytics import (
    build_analytics_architecture,
    build_analytics_benchmarks,
    build_analytics_summary,
)
from backend.runtime import SiteRuntime

router = APIRouter(prefix="/analytics", tags=["analytics"])


@router.get("/summary")
async def get_analytics_summary(request: Request) -> dict[str, Any]:
    runtime: SiteRuntime = request.app.state.runtime
    return build_analytics_summary(runtime)


@router.get("/benchmarks")
async def get_analytics_benchmarks(request: Request) -> dict[str, Any]:
    runtime: SiteRuntime = request.app.state.runtime
    return build_analytics_benchmarks(runtime)


@router.get("/architecture")
async def get_analytics_architecture(request: Request) -> dict[str, Any]:
    runtime: SiteRuntime = request.app.state.runtime
    return build_analytics_architecture(runtime)
