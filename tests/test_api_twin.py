from pathlib import Path

from fastapi.testclient import TestClient

from backend.core.models import SiteState, Worker
from backend.main import create_app


def test_site_and_worker_endpoints(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setenv("WSRMS_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("WSRMS_MODELS_DIR", str(tmp_path))
    app = create_app(start_loop=False)

    with TestClient(app) as client:
        state_res = client.get("/api/v1/site/state")
        assert state_res.status_code == 200
        SiteState.model_validate(state_res.json())

        bad_env = client.put("/api/v1/site/environment", json={"gas_ppm": 999})
        assert bad_env.status_code == 422
        assert bad_env.json()["error"]["code"] == "validation_error"

        ok_env = client.put("/api/v1/site/environment", json={"gas_ppm": 25})
        assert ok_env.status_code == 200
        assert ok_env.json()["environment"]["gas_ppm"] == 25.0

        bad_hr = client.put(
            "/api/v1/workers/042/sensors", json={"heart_rate_bpm": 500}
        )
        assert bad_hr.status_code == 422
        assert bad_hr.json()["error"]["code"] == "validation_error"

        missing_w = client.put(
            "/api/v1/workers/999/sensors", json={"helmet_on": False}
        )
        assert missing_w.status_code == 404
        assert missing_w.json()["error"]["code"] == "not_found"

        move_res = client.post(
            "/api/v1/workers/042/move",
            json={"x": 100.0, "z": -100.0, "mode": "walk"},
        )
        assert move_res.status_code == 200
        moved = Worker.model_validate(move_res.json())
        assert moved.target is not None
        assert moved.target.x == 30.0
        assert moved.target.z == -30.0

        app.state.runtime.step()
        after_step = client.get("/api/v1/site/state").json()
        assert after_step["tick"] == 1

        fall_res = client.post(
            "/api/v1/workers/042/events",
            json={"type": "fall", "active": True},
        )
        assert fall_res.status_code == 200
        assert fall_res.json()["sensors"]["fall_detected"] is True
        assert fall_res.json()["target"] is None

        scenarios_res = client.get("/api/v1/scenarios")
        assert scenarios_res.status_code == 200
        assert len(scenarios_res.json()) >= 1

        bad_scen = client.post("/api/v1/scenarios/nonexistent/apply")
        assert bad_scen.status_code == 404
        assert bad_scen.json()["error"]["code"] == "not_found"

        apply_res = client.post("/api/v1/scenarios/gas_leak/apply")
        assert apply_res.status_code == 200
        assert apply_res.json()["scenario"] == "gas_leak"
        app.state.runtime.step()

        inc_res = client.get("/api/v1/incidents")
        assert inc_res.status_code == 200
        types = {item["type"] for item in inc_res.json()["items"]}
        assert "zone_breach" in types or "risk_level" in types

        reset_res = client.post("/api/v1/site/reset")
        assert reset_res.status_code == 200
        assert reset_res.json()["scenario"] is None
