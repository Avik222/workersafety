import json
import sqlite3
from datetime import datetime
from pathlib import Path
from typing import Any

from backend.core.models import (
    Incident,
    IncidentSource,
    IncidentType,
    RiskLevel,
    format_utc_z,
)
from backend.db.database import get_connection, init_db


def _row_to_incident(row: sqlite3.Row) -> Incident:
    return Incident(
        id=int(row["id"]),
        ts=datetime.fromisoformat(str(row["ts"])),
        type=row["type"],
        severity=row["severity"],
        source=row["source"],
        worker_id=row["worker_id"],
        zone_id=row["zone_id"],
        score=row["score"],
        message=str(row["message"]),
        details=json.loads(str(row["details"])),
        acknowledged=bool(row["acknowledged"]),
        alert_latency_ms=row["alert_latency_ms"],
    )


class IncidentRepository:
    def __init__(self, path: Path | None = None) -> None:
        self._path = path

    def init(self) -> None:
        init_db(self._path)

    def insert(
        self,
        ts: datetime,
        incident_type: IncidentType,
        severity: RiskLevel,
        source: IncidentSource,
        message: str,
        worker_id: str | None = None,
        zone_id: str | None = None,
        score: int | None = None,
        details: dict[str, Any] | None = None,
        acknowledged: bool = False,
        alert_latency_ms: float | None = None,
    ) -> Incident:
        ts_str = format_utc_z(ts)
        details_json = json.dumps(details or {})
        ack_int = 1 if acknowledged else 0
        with get_connection(self._path) as conn:
            cursor = conn.execute(
                """
                INSERT INTO incidents (
                    ts, type, severity, source, worker_id, zone_id,
                    score, message, details, acknowledged, alert_latency_ms
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    ts_str,
                    incident_type,
                    severity,
                    source,
                    worker_id,
                    zone_id,
                    score,
                    message,
                    details_json,
                    ack_int,
                    alert_latency_ms,
                ),
            )
            row_id = int(cursor.lastrowid)
            row = conn.execute(
                "SELECT * FROM incidents WHERE id = ?", (row_id,)
            ).fetchone()
            assert row is not None
            return _row_to_incident(row)

    def get(self, incident_id: int) -> Incident | None:
        with get_connection(self._path) as conn:
            row = conn.execute(
                "SELECT * FROM incidents WHERE id = ?", (incident_id,)
            ).fetchone()
            return _row_to_incident(row) if row is not None else None

    def list(
        self,
        limit: int = 50,
        offset: int = 0,
        incident_type: str | None = None,
        severity: str | None = None,
        source: str | None = None,
        acknowledged: bool | None = None,
    ) -> tuple[list[Incident], int]:
        clauses: list[str] = []
        params: list[Any] = []
        if incident_type is not None:
            clauses.append("type = ?")
            params.append(incident_type)
        if severity is not None:
            clauses.append("severity = ?")
            params.append(severity)
        if source is not None:
            clauses.append("source = ?")
            params.append(source)
        if acknowledged is not None:
            clauses.append("acknowledged = ?")
            params.append(1 if acknowledged else 0)

        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        with get_connection(self._path) as conn:
            total_row = conn.execute(
                f"SELECT COUNT(*) AS cnt FROM incidents {where}", params
            ).fetchone()
            total = int(total_row["cnt"]) if total_row is not None else 0
            rows = conn.execute(
                f"SELECT * FROM incidents {where} ORDER BY id DESC LIMIT ? OFFSET ?",
                [*params, limit, offset],
            ).fetchall()
            return [_row_to_incident(r) for r in rows], total

    def acknowledge(self, incident_id: int) -> Incident | None:
        with get_connection(self._path) as conn:
            cursor = conn.execute(
                "UPDATE incidents SET acknowledged = 1 WHERE id = ?",
                (incident_id,),
            )
            if cursor.rowcount == 0:
                return None
            row = conn.execute(
                "SELECT * FROM incidents WHERE id = ?", (incident_id,)
            ).fetchone()
            return _row_to_incident(row) if row is not None else None

    def clear(self) -> int:
        with get_connection(self._path) as conn:
            cursor = conn.execute("DELETE FROM incidents")
            return int(cursor.rowcount)

    def counts(self) -> dict[str, Any]:
        with get_connection(self._path) as conn:
            total_row = conn.execute(
                """
                SELECT
                    COUNT(*) AS total,
                    SUM(CASE WHEN acknowledged = 0 THEN 1 ELSE 0 END) AS unack
                FROM incidents
                """
            ).fetchone()
            total = int(total_row["total"]) if total_row else 0
            unack = int(total_row["unack"] or 0) if total_row else 0

            def _group(column: str) -> dict[str, int]:
                rows = conn.execute(
                    f"SELECT {column} AS k, COUNT(*) AS cnt FROM incidents GROUP BY {column}"
                ).fetchall()
                return {str(r["k"]): int(r["cnt"]) for r in rows if int(r["cnt"]) > 0}

            return {
                "total": total,
                "unacknowledged": unack,
                "by_type": _group("type"),
                "by_severity": _group("severity"),
                "by_source": _group("source"),
            }

    def counts_by_worker(self) -> dict[str, int]:
        with get_connection(self._path) as conn:
            rows = conn.execute(
                """
                SELECT worker_id, COUNT(*) AS cnt
                FROM incidents
                WHERE worker_id IS NOT NULL
                GROUP BY worker_id
                """
            ).fetchall()
            return {str(r["worker_id"]): int(r["cnt"]) for r in rows}

    def recent_alert_latencies(self, limit: int = 500) -> list[float]:
        with get_connection(self._path) as conn:
            rows = conn.execute(
                """
                SELECT alert_latency_ms
                FROM incidents
                WHERE alert_latency_ms IS NOT NULL
                ORDER BY id DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
            return [float(r["alert_latency_ms"]) for r in rows]
