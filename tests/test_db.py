from datetime import UTC, datetime
from pathlib import Path

from backend.db.incidents import IncidentRepository


def test_incident_repository_crud_and_counts(monkeypatch, tmp_path: Path) -> None:
    monkeypatch.setenv("WSRMS_DATA_DIR", str(tmp_path))
    repo = IncidentRepository()
    repo.init()

    ts1 = datetime(2026, 11, 29, 10, 0, 0, tzinfo=UTC)
    ts2 = datetime(2026, 11, 29, 10, 0, 5, tzinfo=UTC)
    ts3 = datetime(2026, 11, 29, 10, 0, 10, tzinfo=UTC)

    inc1 = repo.insert(
        ts=ts1,
        incident_type="zone_breach",
        severity="HIGH",
        source="twin",
        worker_id="042",
        zone_id="zone_pit",
        score=62,
        message="Worker #042 entered Gas / Excavation Pit",
        details={"zone": "zone_pit"},
        alert_latency_ms=11.5,
    )
    inc2 = repo.insert(
        ts=ts2,
        incident_type="ppe_violation",
        severity="MODERATE",
        source="vision",
        message="Missing helmet in photo",
        details={"person_id": 1, "violation": "no_helmet", "confidence": 0.85},
    )
    inc3 = repo.insert(
        ts=ts3,
        incident_type="sos",
        severity="CRITICAL",
        source="twin",
        worker_id="018",
        score=95,
        message="Worker #018 pressed SOS",
    )

    fetched = repo.get(inc2.id)
    assert fetched is not None
    assert fetched.details == {"person_id": 1, "violation": "no_helmet", "confidence": 0.85}

    items, total = repo.list(limit=2, offset=0)
    assert total == 3
    assert [item.id for item in items] == [inc3.id, inc2.id]

    filtered, f_total = repo.list(source="vision")
    assert f_total == 1
    assert filtered[0].id == inc2.id

    acked = repo.acknowledge(inc1.id)
    assert acked is not None
    assert acked.acknowledged is True
    assert repo.acknowledge(9999) is None

    unack_items, unack_total = repo.list(acknowledged=False)
    assert unack_total == 2
    assert {i.id for i in unack_items} == {inc2.id, inc3.id}

    counts = repo.counts()
    assert counts["total"] == 3
    assert counts["unacknowledged"] == 2
    assert counts["by_type"] == {"zone_breach": 1, "ppe_violation": 1, "sos": 1}
    assert counts["by_severity"] == {"HIGH": 1, "MODERATE": 1, "CRITICAL": 1}
    assert counts["by_source"] == {"twin": 2, "vision": 1}

    deleted = repo.clear()
    assert deleted == 3
    empty_items, empty_total = repo.list()
    assert empty_items == []
    assert empty_total == 0
