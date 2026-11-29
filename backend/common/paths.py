import os
from pathlib import Path

from backend.common.config import load_config


def repo_root() -> Path:
    return Path(__file__).resolve().parent.parent.parent


def data_dir() -> Path:
    override = os.environ.get("WSRMS_DATA_DIR")
    if override:
        path = Path(override).resolve()
    else:
        configured = load_config()["paths"]["data_dir"]
        path = (repo_root() / configured).resolve()
    path.mkdir(parents=True, exist_ok=True)
    return path


def models_dir() -> Path:
    override = os.environ.get("WSRMS_MODELS_DIR")
    if override:
        path = Path(override).resolve()
    else:
        configured = load_config()["paths"]["models_dir"]
        path = (repo_root() / configured).resolve()
    path.mkdir(parents=True, exist_ok=True)
    return path


def db_path() -> Path:
    configured_db = load_config()["paths"]["db_file"]
    override = os.environ.get("WSRMS_DATA_DIR")
    if override:
        path = data_dir() / Path(configured_db).name
    else:
        path = (repo_root() / configured_db).resolve()
        path.parent.mkdir(parents=True, exist_ok=True)
    return path
