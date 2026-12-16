import asyncio
import os
import secrets
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import APIRouter, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from backend.api import (
    analytics,
    config_public,
    incidents,
    mobile,
    mobile_ws,
    scenarios,
    site,
    stream,
    vision,
    workers,
)
from backend.api.errors import register_exception_handlers
from backend.common.config import load_config
from backend.db.database import check_db_ok
from backend.ml.predictor import NullPredictor
from backend.runtime import SiteRuntime


def create_app(start_loop: bool = True) -> FastAPI:
    config = load_config()
    app_cfg = config["app"]
    api_cfg = config["api"]

    @asynccontextmanager
    async def lifespan(application: FastAPI) -> AsyncIterator[None]:
        runtime = SiteRuntime(load_config())
        application.state.runtime = runtime
        loop_task: asyncio.Task[None] | None = None
        if start_loop:
            loop_task = asyncio.create_task(runtime.run_loop())
        try:
            yield
        finally:
            if loop_task is not None:
                loop_task.cancel()
                try:
                    await loop_task
                except asyncio.CancelledError:
                    pass

    application = FastAPI(
        title=app_cfg["name"],
        version=app_cfg["version"],
        lifespan=lifespan,
    )
    supervisor_key = os.environ.get("WORKER_SAFETY_SUPERVISOR_KEY") or secrets.token_urlsafe(24)
    application.state.supervisor_key = supervisor_key
    sec_cfg = config.get("security", {})
    require_sup_key = bool(sec_cfg.get("require_supervisor_key", True))
    sup_header = str(sec_cfg.get("supervisor_key_header", "X-Supervisor-Key"))
    sup_query = str(sec_cfg.get("supervisor_key_query", "key"))
    api_prefix = str(app_cfg["api_prefix"])
    public_api_paths = {
        f"{api_prefix}/health",
        f"{api_prefix}/config/public",
        f"{api_prefix}/mobile/workers",
        f"{api_prefix}/mobile/pair",
        f"{api_prefix}/mobile/unpair",
        f"{api_prefix}/mobile/me",
        f"{api_prefix}/mobile/telemetry",
        f"{api_prefix}/mobile/events",
        f"{api_prefix}/mobile/ppe-scan",
        f"{api_prefix}/mobile/ws",
        f"{api_prefix}/mobile/pairing-step",
    }

    @application.middleware("http")
    async def supervisor_auth_middleware(request: Request, call_next):
        path = request.url.path
        if (
            require_sup_key
            and path.startswith(api_prefix)
            and path not in public_api_paths
            and request.method != "OPTIONS"
        ):
            provided = request.headers.get(sup_header) or request.query_params.get(sup_query) or ""
            if not secrets.compare_digest(provided, supervisor_key):
                return JSONResponse(
                    status_code=401,
                    content={
                        "error": {
                            "code": "unauthorized",
                            "message": "Invalid or missing supervisor key",
                            "details": {},
                        }
                    },
                )
        return await call_next(request)

    application.add_middleware(
        CORSMiddleware,
        allow_origins=api_cfg["cors_origins"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    register_exception_handlers(application)

    router = APIRouter(prefix=app_cfg["api_prefix"])

    @router.get("/health")
    async def get_health(request: Request) -> dict[str, object]:
        runtime: SiteRuntime = request.app.state.runtime
        db_status = "ok" if check_db_ok() else "error"
        hazard_status = (
            "missing" if isinstance(runtime.predictor, NullPredictor) else "loaded"
        )
        return {
            "status": "ok" if db_status == "ok" else "error",
            "version": app_cfg["version"],
            "db": db_status,
            "hazard_model": hazard_status,
            "vision_model": runtime.vision_store.status().state,
            "mobile_sessions": runtime.mobile_sessions.active_session_count(),
        }

    router.include_router(config_public.router)
    router.include_router(site.router)
    router.include_router(workers.router)
    router.include_router(scenarios.router)
    router.include_router(incidents.router)
    router.include_router(stream.router)
    router.include_router(vision.router)
    router.include_router(analytics.router)
    router.include_router(mobile.router)
    router.include_router(mobile_ws.router)

    application.include_router(router)
    dist_dir = Path(config.get("paths", {}).get("frontend_dist", "frontend/dist"))
    if dist_dir.exists():
        application.mount("/", StaticFiles(directory=str(dist_dir), html=True), name="static")
    return application


app = create_app()
