from pathlib import Path

from fastapi.testclient import TestClient

from backend.main import create_app


def test_health_ok(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setenv("WSRMS_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("WSRMS_MODELS_DIR", str(tmp_path))
    with TestClient(create_app(start_loop=False)) as client:
        response = client.get("/api/v1/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["db"] == "ok"
    assert body["hazard_model"] == "missing"
    assert body["vision_model"] == "not_loaded"
    assert isinstance(body["version"], str)


def test_unknown_path_error_shape(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setenv("WSRMS_DATA_DIR", str(tmp_path))
    with TestClient(create_app()) as client:
        response = client.get("/api/v1/does-not-exist")
    assert response.status_code == 404
    body = response.json()
    assert body["error"]["code"] == "not_found"
    assert isinstance(body["error"]["message"], str)
    assert isinstance(body["error"]["details"], dict)


def test_bad_request_error_shape(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setenv("WSRMS_DATA_DIR", str(tmp_path))
    app = create_app()

    @app.get("/api/v1/_test_validation")
    def _test_validation(count: int) -> dict[str, int]:
        return {"count": count}

    with TestClient(app) as client:
        response = client.get("/api/v1/_test_validation?count=abc")
    assert response.status_code == 422
    body = response.json()
    assert body["error"]["code"] == "validation_error"
    assert isinstance(body["error"]["message"], str)
    assert "errors" in body["error"]["details"]
