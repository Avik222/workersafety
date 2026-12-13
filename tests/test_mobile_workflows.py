import uuid
from datetime import UTC, datetime, timedelta

import cv2
import numpy as np
from fastapi.testclient import TestClient

from backend.common.config import load_config
from backend.main import create_app
from backend.vision.models import RawDetection


class _FakePersonDetector:
    def detect(self, image_bgr: np.ndarray, conf: float, iou: float) -> list[RawDetection]:
        return [
            RawDetection(
                role="person",
                label="person",
                confidence=0.95,
                bbox=[0.2, 0.1, 0.8, 0.9],
            )
        ]


class _FakePpeHelmetNoVestDetector:
    def detect(self, image_bgr: np.ndarray, conf: float, iou: float) -> list[RawDetection]:
        return [
            RawDetection(
                role="helmet",
                label="helmet",
                confidence=0.9,
                bbox=[0.35, 0.1, 0.65, 0.3],
            ),
            RawDetection(
                role="no_vest",
                label="no-vest",
                confidence=0.88,
                bbox=[0.3, 0.35, 0.7, 0.65],
            ),
        ]


def _make_png_bytes() -> bytes:
    img = np.full((120, 120, 3), 128, dtype=np.uint8)
    ok, buf = cv2.imencode(".png", img)
    assert ok
    return buf.tobytes()


def _pair_worker(client: TestClient, worker_id: str = "042", pin: str = "1234") -> str:
    resp = client.post(
        "/api/v1/mobile/pair",
        json={"worker_id": worker_id, "pin": pin, "device": {"label": "Pixel 8"}},
    )
    assert resp.status_code == 200
    return resp.json()["token"]


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_w1_shift_start() -> None:
    app = create_app(load_config())
    with TestClient(app) as client:
        workers = client.get("/api/v1/mobile/workers").json()
        assert any(w["id"] == "042" and not w["phone_online"] for w in workers)

        bad_pin = client.post(
            "/api/v1/mobile/pair",
            json={"worker_id": "042", "pin": "9999"},
        )
        assert bad_pin.status_code == 401

        token1 = _pair_worker(client, "042")
        me = client.get("/api/v1/mobile/me", headers=_auth(token1))
        assert me.status_code == 200
        assert me.json()["worker"]["id"] == "042"

        tel = client.post(
            "/api/v1/mobile/telemetry",
            headers=_auth(token1),
            json={
                "ts": datetime.now(UTC).isoformat(),
                "battery_pct": 85,
                "motion": {"state": "walking"},
            },
        )
        assert tel.status_code == 200

        workers_after = client.get("/api/v1/mobile/workers").json()
        assert any(w["id"] == "042" and w["phone_online"] for w in workers_after)

        with client.websocket_connect(f"/api/v1/mobile/ws?token={token1}") as ws:
            welcome = ws.receive_json()
            assert welcome["type"] == "welcome"

            token2 = _pair_worker(client, "042")
            revoked = ws.receive_json()
            assert revoked["type"] == "session_revoked"

        assert client.get("/api/v1/mobile/me", headers=_auth(token1)).status_code == 401
        assert client.post("/api/v1/mobile/unpair", headers=_auth(token2)).status_code == 200
        assert client.get("/api/v1/mobile/me", headers=_auth(token2)).status_code == 401


def test_w2_danger_zone() -> None:
    cfg = load_config()
    app = create_app(cfg)
    with TestClient(app) as client:
        client.delete("/api/v1/incidents")
        token = _pair_worker(client, "042")
        crane = next(z for z in cfg["site"]["zones"] if z["id"] == "zone_crane")
        cx, cz = crane["center"]

        with client.websocket_connect(f"/api/v1/mobile/ws?token={token}") as ws:
            assert ws.receive_json()["type"] == "welcome"
            ev = client.post(
                "/api/v1/mobile/events",
                headers=_auth(token),
                json={
                    "client_id": uuid.uuid4().hex,
                    "ts": datetime.now(UTC).isoformat(),
                    "type": "position",
                    "payload": {"x": cx, "z": cz, "mode": "teleport"},
                },
            )
            assert ev.status_code == 200
            app.state.runtime.step()

            received_types = []
            for _ in range(3):
                msg = ws.receive_json()
                received_types.append(msg["type"])
                if msg["type"] == "alert":
                    assert msg["data"]["kind"] == "zone_warning"
                    break
            assert "alert" in received_types

        me = client.get("/api/v1/mobile/me", headers=_auth(token)).json()
        assert me["worker"]["zone_id"] == "zone_crane"
        assert me["worker"]["risk"]["components"]["zone_breach"] > 0


def test_w3_fall_confirmed_by_timeout() -> None:
    cfg = load_config()
    app = create_app(cfg)
    with TestClient(app) as client:
        client.delete("/api/v1/incidents")
        token = _pair_worker(client, "042")
        resp = client.post(
            "/api/v1/mobile/events",
            headers=_auth(token),
            json={
                "client_id": uuid.uuid4().hex,
                "ts": datetime.now(UTC).isoformat(),
                "type": "fall_confirmed",
                "payload": {"confirmed_by": "timeout"},
            },
        )
        assert resp.status_code == 200
        assert resp.json()["incident_id"] is not None

        me = client.get("/api/v1/mobile/me", headers=_auth(token)).json()
        assert me["worker"]["risk"]["score"] >= cfg["risk"]["event_floors"]["fall"]
        assert me["worker"]["target"] is None

        incs = client.get("/api/v1/incidents?source=mobile").json()["items"]
        assert any(i["type"] == "fall" and i["source"] == "mobile" for i in incs)


def test_w4_fall_cancelled() -> None:
    app = create_app(load_config())
    with TestClient(app) as client:
        client.delete("/api/v1/incidents")
        token = _pair_worker(client, "042")

        c_only = client.post(
            "/api/v1/mobile/events",
            headers=_auth(token),
            json={
                "client_id": uuid.uuid4().hex,
                "ts": datetime.now(UTC).isoformat(),
                "type": "fall_cancelled",
                "payload": {},
            },
        )
        assert c_only.status_code == 200
        assert c_only.json()["incident_id"] is None
        assert client.get("/api/v1/incidents?source=mobile").json()["items"] == []

        client.post(
            "/api/v1/mobile/events",
            headers=_auth(token),
            json={
                "client_id": uuid.uuid4().hex,
                "ts": datetime.now(UTC).isoformat(),
                "type": "fall_confirmed",
                "payload": {"confirmed_by": "worker"},
            },
        )
        client.post(
            "/api/v1/mobile/events",
            headers=_auth(token),
            json={
                "client_id": uuid.uuid4().hex,
                "ts": datetime.now(UTC).isoformat(),
                "type": "fall_cancelled",
                "payload": {},
            },
        )
        me = client.get("/api/v1/mobile/me", headers=_auth(token)).json()
        assert "fall" not in me["worker"]["active_alerts"]


def test_w5_sos_and_acknowledge() -> None:
    app = create_app(load_config())
    with TestClient(app) as client:
        client.delete("/api/v1/incidents")
        token = _pair_worker(client, "018")

        with client.websocket_connect(f"/api/v1/mobile/ws?token={token}") as ws:
            assert ws.receive_json()["type"] == "welcome"
            sos_resp = client.post(
                "/api/v1/mobile/events",
                headers=_auth(token),
                json={
                    "client_id": uuid.uuid4().hex,
                    "ts": datetime.now(UTC).isoformat(),
                    "type": "sos",
                    "payload": {},
                },
            )
            inc_id = sos_resp.json()["incident_id"]
            assert inc_id is not None

            ack = client.post(f"/api/v1/incidents/{inc_id}/acknowledge")
            assert ack.status_code == 200

            msg = ws.receive_json()
            assert msg["type"] == "alert"
            assert msg["data"]["kind"] == "help_acknowledged"

        client.post(
            "/api/v1/mobile/events",
            headers=_auth(token),
            json={
                "client_id": uuid.uuid4().hex,
                "ts": datetime.now(UTC).isoformat(),
                "type": "sos_cancelled",
                "payload": {},
            },
        )
        me = client.get("/api/v1/mobile/me", headers=_auth(token)).json()
        assert "sos" not in me["worker"]["active_alerts"]


def test_w6_hazard_report() -> None:
    app = create_app(load_config())
    with TestClient(app) as client:
        client.delete("/api/v1/incidents")
        token = _pair_worker(client, "027")
        resp = client.post(
            "/api/v1/mobile/events",
            headers=_auth(token),
            json={
                "client_id": uuid.uuid4().hex,
                "ts": datetime.now(UTC).isoformat(),
                "type": "hazard_report",
                "payload": {"hazard_type": "gas_smell", "note": "Near pit"},
            },
        )
        assert resp.status_code == 200
        items = client.get("/api/v1/incidents?source=mobile").json()["items"]
        assert len(items) == 1
        assert items[0]["type"] == "hazard_report"
        assert items[0]["details"]["hazard_type"] == "gas_smell"


def test_w7_broadcast() -> None:
    app = create_app(load_config())
    with TestClient(app) as client:
        t1 = _pair_worker(client, "042")
        t2 = _pair_worker(client, "018")

        with (
            client.websocket_connect(f"/api/v1/mobile/ws?token={t1}") as ws1,
            client.websocket_connect(f"/api/v1/mobile/ws?token={t2}") as ws2,
        ):
            assert ws1.receive_json()["type"] == "welcome"
            assert ws2.receive_json()["type"] == "welcome"

            b1 = client.post(
                "/api/v1/broadcasts",
                json={
                    "message": "Evacuate now",
                    "severity": "CRITICAL",
                    "target": "all",
                    "requires_ack": True,
                },
            )
            assert b1.status_code == 200
            bid = b1.json()["id"]

            assert ws1.receive_json()["type"] == "broadcast"
            assert ws2.receive_json()["type"] == "broadcast"

            me1 = client.get("/api/v1/mobile/me", headers=_auth(t1)).json()
            assert len(me1["pending_broadcasts"]) == 1

            client.post(
                "/api/v1/mobile/events",
                headers=_auth(t1),
                json={
                    "client_id": uuid.uuid4().hex,
                    "ts": datetime.now(UTC).isoformat(),
                    "type": "ack_broadcast",
                    "payload": {"broadcast_id": bid},
                },
            )
            all_b = client.get("/api/v1/broadcasts").json()
            assert "042" in all_b[0]["acks"]


def test_w8_offline_replay() -> None:
    app = create_app(load_config())
    with TestClient(app) as client:
        client.delete("/api/v1/incidents")
        token = _pair_worker(client, "033")
        cid = uuid.uuid4().hex
        old_ts = (datetime.now(UTC) - timedelta(minutes=5)).isoformat()

        r1 = client.post(
            "/api/v1/mobile/events",
            headers=_auth(token),
            json={
                "client_id": cid,
                "ts": old_ts,
                "type": "hazard_report",
                "payload": {"hazard_type": "slip_trip"},
            },
        )
        r2 = client.post(
            "/api/v1/mobile/events",
            headers=_auth(token),
            json={
                "client_id": cid,
                "ts": old_ts,
                "type": "hazard_report",
                "payload": {"hazard_type": "slip_trip"},
            },
        )
        assert r1.json()["duplicate"] is False
        assert r2.json()["duplicate"] is True
        assert r1.json()["incident_id"] == r2.json()["incident_id"]
        assert len(client.get("/api/v1/incidents?source=mobile").json()["items"]) == 1


def test_w9_battery_alerts() -> None:
    app = create_app(load_config())
    with TestClient(app) as client:
        token = _pair_worker(client, "042")
        with client.websocket_connect(f"/api/v1/mobile/ws?token={token}") as ws:
            assert ws.receive_json()["type"] == "welcome"
            client.post(
                "/api/v1/mobile/telemetry",
                headers=_auth(token),
                json={"ts": datetime.now(UTC).isoformat(), "battery_pct": 18},
            )
            msg1 = ws.receive_json()
            assert msg1["type"] == "alert"
            assert msg1["data"]["kind"] == "device"

            client.post(
                "/api/v1/mobile/telemetry",
                headers=_auth(token),
                json={"ts": datetime.now(UTC).isoformat(), "battery_pct": 8},
            )
            msg2 = ws.receive_json()
            assert msg2["type"] == "alert"
            assert msg2["data"]["severity"] == "CRITICAL"


def test_w10_ppe_check_and_scan() -> None:
    app = create_app(load_config())
    with TestClient(app) as client:
        client.delete("/api/v1/incidents")
        runtime = app.state.runtime
        store = runtime.vision_store
        store._state = "loaded"
        store._ppe_capable = True
        store._classes = {"person": "person", "helmet": "helmet", "no_vest": "no-vest"}
        store.load = lambda: store.status()
        runtime.vision_service._custom_person_detector = _FakePersonDetector()
        runtime.vision_service._custom_ppe_detector = _FakePpeHelmetNoVestDetector()

        token = _pair_worker(client, "042")
        scan = client.post(
            "/api/v1/mobile/ppe-scan",
            headers=_auth(token),
            files={"image": ("selfie.png", _make_png_bytes(), "image/png")},
        )
        assert scan.status_code == 200
        body = scan.json()
        assert body["passed"] is False
        assert body["helmet"] == "worn"
        assert body["vest"] == "missing"

        incs = client.get("/api/v1/incidents?source=mobile").json()["items"]
        assert any(i["type"] == "ppe_violation" for i in incs)


def test_mobile_security_and_rate_limit() -> None:
    app = create_app(load_config())
    with TestClient(app) as client:
        assert client.get("/api/v1/mobile/me").status_code == 401
        assert client.get("/api/v1/mobile/me", headers=_auth("bad.token")).status_code == 401

        token = _pair_worker(client, "042")
        bad_hr = client.post(
            "/api/v1/mobile/telemetry",
            headers=_auth(token),
            json={"ts": datetime.now(UTC).isoformat(), "heart_rate_bpm": 999},
        )
        assert bad_hr.status_code == 422

        app.state.runtime.mobile_sessions._max_events_per_min = 2
        for _ in range(2):
            ok = client.post(
                "/api/v1/mobile/events",
                headers=_auth(token),
                json={
                    "client_id": uuid.uuid4().hex,
                    "ts": datetime.now(UTC).isoformat(),
                    "type": "fall_cancelled",
                    "payload": {},
                },
            )
            assert ok.status_code == 200

        limited = client.post(
            "/api/v1/mobile/events",
            headers=_auth(token),
            json={
                "client_id": uuid.uuid4().hex,
                "ts": datetime.now(UTC).isoformat(),
                "type": "fall_cancelled",
                "payload": {},
            },
        )
        assert limited.status_code == 429


def test_mobile_config_validation() -> None:
    cfg = load_config()
    mob = cfg["mobile"]
    assert mob["enabled"] is True
    hazard_ids = [h["id"] for h in mob["hazard_types"]]
    assert len(hazard_ids) == len(set(hazard_ids))
    assert len(mob["broadcast_templates"]) >= 4
    fall = mob["fall"]
    assert fall["free_fall_g"] < 1.0 < fall["impact_g"]
