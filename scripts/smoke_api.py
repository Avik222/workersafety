import sys
import time

import httpx

from backend.common.config import load_config


def main() -> int:
    cfg = load_config()
    port = cfg["api"]["port"]
    prefix = cfg["app"]["api_prefix"]
    base_url = f"http://127.0.0.1:{port}{prefix}"

    with httpx.Client(base_url=base_url, timeout=10.0) as client:
        client.delete("/incidents").raise_for_status()
        client.post("/site/reset").raise_for_status()
        client.post("/scenarios/gas_leak/apply").raise_for_status()

        deadline = time.monotonic() + 5.0
        found = None
        while time.monotonic() < deadline:
            res = client.get("/incidents")
            res.raise_for_status()
            items = res.json()["items"]
            if items:
                found = items[0]
                break
            time.sleep(0.2)

        client.post("/site/reset").raise_for_status()
        client.delete("/incidents").raise_for_status()

        if found is None:
            print("No incident created within 5 seconds", file=sys.stderr)
            return 1

        print(
            f"Smoke OK: incident id={found['id']} type={found['type']} "
            f"alert_latency_ms={found['alert_latency_ms']}"
        )
        return 0


if __name__ == "__main__":
    raise SystemExit(main())
