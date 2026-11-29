import argparse
import os
import sys
from pathlib import Path

import httpx


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--with-vision", type=Path, default=None)
    parser.add_argument(
        "--base-url",
        default=os.environ.get("WSRMS_API_BASE", "http://127.0.0.1:8000/api/v1"),
    )
    args = parser.parse_args()
    base = args.base_url.rstrip("/")

    with httpx.Client(timeout=60.0) as client:
        health = client.get(f"{base}/health")
        health.raise_for_status()
        print("health:", health.json())

        cfg = client.get(f"{base}/config/public")
        cfg.raise_for_status()
        print("config/public: ok")

        client.delete(f"{base}/incidents").raise_for_status()
        client.post(f"{base}/site/reset").raise_for_status()

        leak = client.post(f"{base}/scenarios/gas_leak/apply")
        leak.raise_for_status()
        print("gas_leak site peak:", leak.json()["site"]["peak_worker_score"])

        incidents = client.get(f"{base}/incidents").json()["items"]
        if not incidents:
            print("FAIL: expected at least one incident after gas_leak", file=sys.stderr)
            return 1

        with_latency = [i for i in incidents if i.get("alert_latency_ms") is not None]
        if not with_latency:
            print("FAIL: expected alert_latency_ms on incident", file=sys.stderr)
            return 1

        target_id = with_latency[0]["id"]
        ack = client.post(f"{base}/incidents/{target_id}/acknowledge")
        ack.raise_for_status()
        if not ack.json().get("acknowledged"):
            print("FAIL: acknowledge did not set acknowledged=true", file=sys.stderr)
            return 1
        print(f"acknowledged incident #{target_id} (latency={with_latency[0]['alert_latency_ms']}ms)")

        summary = client.get(f"{base}/analytics/summary")
        summary.raise_for_status()
        print("analytics/summary totals:", summary.json()["totals"])

        bench = client.get(f"{base}/analytics/benchmarks")
        bench.raise_for_status()
        print("analytics/benchmarks hazard_available:", bench.json()["hazard_model"]["available"])

        arch = client.get(f"{base}/analytics/architecture")
        arch.raise_for_status()
        print("analytics/architecture live:", arch.json()["live"])

        if args.with_vision is not None:
            img_bytes = args.with_vision.read_bytes()
            ext = args.with_vision.suffix.lower()
            mime = (
                "image/png"
                if ext == ".png"
                else "image/webp"
                if ext == ".webp"
                else "image/jpeg"
            )
            scan = client.post(
                f"{base}/vision/scan",
                files={"image": (args.with_vision.name, img_bytes, mime)},
                data={"zones": "[]", "log_incidents": "false"},
            )
            scan.raise_for_status()
            print("vision/scan scene:", scan.json()["scene"])

        client.post(f"{base}/site/reset").raise_for_status()
        client.delete(f"{base}/incidents").raise_for_status()
        print("smoke_e2e: ALL PASSED")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
