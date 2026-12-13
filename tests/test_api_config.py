from pathlib import Path

from fastapi.testclient import TestClient

from backend.main import create_app


def test_public_config_shape_and_no_secrets(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setenv("WSRMS_DATA_DIR", str(tmp_path))
    monkeypatch.setenv("WSRMS_MODELS_DIR", str(tmp_path))
    with TestClient(create_app(start_loop=False)) as client:
        response = client.get("/api/v1/config/public")
    assert response.status_code == 200
    body = response.json()

    expected_keys = {
        "app",
        "simulation",
        "sensor_ranges",
        "environment_defaults",
        "site",
        "risk",
        "alerts",
        "scenarios",
        "vision",
        "mobile",
    }
    assert set(body.keys()) == expected_keys
    assert "pin" not in body["mobile"]
    assert "token_ttl_s" not in body["mobile"]
    assert "seed" not in body["app"]
    assert "paths" not in body
    assert "model_candidates" not in body["vision"]
    assert "fallback_model" not in body["vision"]
    assert "device" not in body["vision"]

    for zone in body["site"]["zones"]:
        assert set(zone["center"].keys()) == {"x", "z"}
    scene = body["site"]["scene"]
    assert set(scene["building"]["center"].keys()) == {"x", "z"}
    assert set(scene["crane"]["base"].keys()) == {"x", "z"}
    assert set(scene["scaffolding"]["center"].keys()) == {"x", "z"}
    for stack in scene["material_stacks"]:
        assert set(stack["center"].keys()) == {"x", "z"}
    for pole in scene["light_poles"]:
        assert set(pole.keys()) == {"x", "z"}
