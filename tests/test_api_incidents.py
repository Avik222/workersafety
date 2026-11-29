from pathlib import Path

from fastapi.testclient import TestClient

from backend.core.models import Incident
from backend.main import create_app


def test_incidents_filter_pagination_ack_and_clear(
    monkeypatch, tmp_path: Path
) -> None:
    monkeypatch.setenv("WSRMS_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("WSRMS_MODELS_DIR", str(tmp_path))
    app = create_app(start_loop=False)

    with TestClient(app) as client:
        client.post("/api/v1/scenarios/worker_fall/apply")
        app.state.runtime.step()
        client.post("/api/v1/workers/018/events", json={"type": "sos", "active": True})
        app.state.runtime.step()

        all_res = client.get("/api/v1/incidents?limit=2&offset=0")
        assert all_res.status_code == 200
        body = all_res.json()
        assert body["total"] >= 2
        assert len(body["items"]) == 2
        first = Incident.model_validate(body["items"][0])

        sos_res = client.get("/api/v1/incidents?type=sos")
        assert sos_res.status_code == 200
        assert sos_res.json()["total"] == 1

        ack_res = client.post(f"/api/v1/incidents/{first.id}/acknowledge")
        assert ack_res.status_code == 200
        assert ack_res.json()["acknowledged"] is True

        missing_ack = client.post("/api/v1/incidents/99999/acknowledge")
        assert missing_ack.status_code == 404
        assert missing_ack.json()["error"]["code"] == "not_found"

        clear_res = client.delete("/api/v1/incidents")
        assert clear_res.status_code == 200
        assert clear_res.json()["deleted"] == body["total"]

        empty_res = client.get("/api/v1/incidents")
        assert empty_res.json() == {"items": [], "total": 0}
