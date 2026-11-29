import json

from backend.common.config import load_config
from backend.vision.model_store import ModelStore


def main() -> None:
    config = load_config()
    store = ModelStore(config)
    status = store.load()
    print(json.dumps(status.model_dump(mode="json"), indent=2))


if __name__ == "__main__":
    main()
