from pathlib import Path

from fastapi.testclient import TestClient

from backend.core.analytics import compute_percentiles
from backend.main import create_app


def test_compute_percentiles_known_values() -> None:
    assert compute_percentiles([]) == {"n": 0, "p50": None, "p95": None}
    res = compute_percentiles([10.0, 20.0, 30.0, 40.0, 50.0])
    assert res["n"] == 5
    assert res["p50"] == 30.0
    assert res["p95"] == 48.0


def test_analytics_empty_db_missing_metrics_and_step_counters(
    monkeypatch, tmp_path: Path
) -> None:
    monkeypatch.setenv("WSRMS_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("WSRMS_MODELS_DIR", str(tmp_path))
    app = create_app(start_loop=False)

    with TestClient(app) as client:
        summary_resp = client.get("/api/v1/analytics/summary")
        assert summary_resp.status_code == 200
        summary = summary_resp.json()
        assert summary["totals"] == {"incidents": 0, "unacknowledged": 0}
        assert summary["by_type"] == {}
        assert summary["by_severity"] == {}
        assert summary["by_source"] == {}
        assert len(summary["worker_stats"]) == 4

        bench_resp = client.get("/api/v1/analytics/benchmarks")
        assert bench_resp.status_code == 200
        bench = bench_resp.json()
        assert bench["hazard_model"]["available"] is False
        assert bench["hazard_model"]["precision"] is None
        assert bench["runtime"]["alert_latency_ms"] == {
            "n": 0,
            "p50": None,
            "p95": None,
        }
        assert len(bench["literature"]) == 2
        assert bench["vision_model"]["state"] == "not_loaded"

        arch_before = client.get("/api/v1/analytics/architecture").json()
        assert len(arch_before["layers"]) == 4
        assert len(arch_before["flows"]) == 3
        before_msgs = arch_before["live"]["messages_total"]

        runtime = app.state.runtime
        runtime.step()

        arch_after = client.get("/api/v1/analytics/architecture").json()
        assert arch_after["live"]["messages_total"] > before_msgs

        summary_after = client.get("/api/v1/analytics/summary").json()
        assert len(summary_after["history"]) >= 1
        assert set(summary_after["history"][0].keys()) == {
            "tick",
            "ts",
            "site_peak",
            "shift_score",
            "zones",
        }
