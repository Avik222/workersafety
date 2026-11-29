from functools import lru_cache
from pathlib import Path
from typing import Any

import yaml

REPO_ROOT = Path(__file__).resolve().parent.parent.parent


@lru_cache(maxsize=1)
def load_config() -> dict[str, Any]:
    config_path = REPO_ROOT / "config.yaml"
    with config_path.open("r", encoding="utf-8") as handle:
        return yaml.safe_load(handle)


def reload_config() -> dict[str, Any]:
    load_config.cache_clear()
    return load_config()
