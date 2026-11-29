import sqlite3

from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.api.errors import register_exception_handlers
from backend.common.config import load_config
from backend.common.paths import db_path


def check_db_writable() -> str:
    try:
        path = db_path()
        conn = sqlite3.connect(str(path))
        conn.execute("SELECT 1")
        conn.close()
        return "ok"
    except (sqlite3.Error, OSError):
        return "error"


def create_app() -> FastAPI:
    config = load_config()
    app_cfg = config["app"]
    api_cfg = config["api"]

    application = FastAPI(title=app_cfg["name"], version=app_cfg["version"])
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
    def get_health() -> dict[str, str]:
        db_status = check_db_writable()
        return {
            "status": "ok" if db_status == "ok" else "error",
            "version": app_cfg["version"],
            "db": db_status,
            "hazard_model": "missing",
            "vision_model": "not_loaded",
        }

    application.include_router(router)
    return application


app = create_app()
