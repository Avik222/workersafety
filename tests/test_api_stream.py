from pathlib import Path

from fastapi.testclient import TestClient

from backend.main import create_app


def test_websocket_stream_hello_state_and_incident(
    monkeypatch, tmp_path: Path
) -> None:
    monkeypatch.setenv("WSRMS_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("WSRMS_MODELS_DIR", str(tmp_path))
    app = create_app(start_loop=False)

    with TestClient(app) as client, client.websocket_connect("/api/v1/ws/stream") as ws:
            hello = ws.receive_json()
            assert hello["type"] == "hello"
            assert hello["data"]["api_version"] == "1.0"

            app.state.runtime.step()
            state_frame = ws.receive_json()
            assert state_frame["type"] == "state"
            assert state_frame["data"]["tick"] == 1

            client.post("/api/v1/scenarios/worker_fall/apply")
            app.state.runtime.step()

            received_types: list[str] = []
            for _ in range(10):
                frame = ws.receive_json()
                received_types.append(frame["type"])
                if frame["type"] == "incident":
                    break
            assert "incident" in received_types
