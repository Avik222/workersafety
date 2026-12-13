import uuid
from datetime import UTC, datetime, timedelta

from fastapi.testclient import TestClient

from backend.common.config import load_config
from backend.main import create_app


def _auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_full_shift_two_workers() -> None:
    cfg = load_config()
    app = create_app(cfg)
    with TestClient(app) as client:
        client.delete("/api/v1/incidents")

        t042 = client.post(
            "/api/v1/mobile/pair",
            json={"worker_id": "042", "pin": "1234", "device": {"label": "Phone A"}},
        ).json()["token"]
        t018 = client.post(
            "/api/v1/mobile/pair",
            json={"worker_id": "018", "pin": "1234", "device": {"label": "Phone B"}},
        ).json()["token"]

        for tok in (t042, t018):
            r = client.post(
                "/api/v1/mobile/events",
                headers=_auth(tok),
                json={
                    "client_id": uuid.uuid4().hex,
                    "ts": datetime.now(UTC).isoformat(),
                    "type": "ppe_check",
                    "payload": {"helmet": "worn", "vest": "worn", "source": "self_report"},
                },
            )
            assert r.status_code == 200

        pit = next(z for z in cfg["site"]["zones"] if z["id"] == "zone_pit")
        px, pz = pit["center"]

        with (
            client.websocket_connect(f"/api/v1/mobile/ws?token={t042}") as ws042,
            client.websocket_connect(f"/api/v1/mobile/ws?token={t018}") as ws018,
        ):
            assert ws042.receive_json()["type"] == "welcome"
            assert ws018.receive_json()["type"] == "welcome"

            client.post(
                "/api/v1/mobile/events",
                headers=_auth(t042),
                json={
                    "client_id": uuid.uuid4().hex,
                    "ts": datetime.now(UTC).isoformat(),
                    "type": "position",
                    "payload": {"x": px, "z": pz, "mode": "teleport"},
                },
            )
            app.state.runtime.step()
            msg_zone = ws042.receive_json()
            assert msg_zone["type"] == "alert"
            assert msg_zone["data"]["kind"] == "zone_warning"

            client.post("/api/v1/scenarios/gas_leak/apply")
            app.state.runtime.step()

            fall_res = client.post(
                "/api/v1/mobile/events",
                headers=_auth(t018),
                json={
                    "client_id": uuid.uuid4().hex,
                    "ts": datetime.now(UTC).isoformat(),
                    "type": "fall_confirmed",
                    "payload": {"confirmed_by": "timeout"},
                },
            )
            fall_inc_id = fall_res.json()["incident_id"]
            assert fall_inc_id is not None

            client.post(f"/api/v1/incidents/{fall_inc_id}/acknowledge")
            found_ack = False
            for _ in range(10):
                frame = ws018.receive_json()
                if frame["type"] == "alert" and frame["data"]["kind"] == "help_acknowledged":
                    found_ack = True
                    break
            assert found_ack

            b_res = client.post(
                "/api/v1/broadcasts",
                json={
                    "message": "Evacuate site",
                    "severity": "CRITICAL",
                    "target": "all",
                    "requires_ack": True,
                },
            )
            bid = b_res.json()["id"]
            client.post(
                "/api/v1/mobile/events",
                headers=_auth(t042),
                json={
                    "client_id": uuid.uuid4().hex,
                    "ts": datetime.now(UTC).isoformat(),
                    "type": "ack_broadcast",
                    "payload": {"broadcast_id": bid},
                },
            )

            dup_cid = uuid.uuid4().hex
            old_ts = (datetime.now(UTC) - timedelta(minutes=2)).isoformat()
            d1 = client.post(
                "/api/v1/mobile/events",
                headers=_auth(t042),
                json={
                    "client_id": dup_cid,
                    "ts": old_ts,
                    "type": "hazard_report",
                    "payload": {"hazard_type": "gas_smell"},
                },
            )
            d2 = client.post(
                "/api/v1/mobile/events",
                headers=_auth(t042),
                json={
                    "client_id": dup_cid,
                    "ts": old_ts,
                    "type": "hazard_report",
                    "payload": {"hazard_type": "gas_smell"},
                },
            )
            assert d1.json()["duplicate"] is False
            assert d2.json()["duplicate"] is True

        summary = client.get("/api/v1/analytics/summary").json()
        assert summary["totals"]["incidents"] >= 3
        assert summary["by_source"].get("mobile", 0) == 2
        assert summary["by_type"].get("hazard_report", 0) == 1
