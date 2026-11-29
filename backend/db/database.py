import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

from backend.common.paths import db_path

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS incidents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ts TEXT NOT NULL,
    type TEXT NOT NULL,
    severity TEXT NOT NULL,
    source TEXT NOT NULL,
    worker_id TEXT NULL,
    zone_id TEXT NULL,
    score INTEGER NULL,
    message TEXT NOT NULL,
    details TEXT NOT NULL,
    acknowledged INTEGER NOT NULL DEFAULT 0,
    alert_latency_ms REAL NULL
);
CREATE INDEX IF NOT EXISTS idx_incidents_ts ON incidents (ts);
CREATE INDEX IF NOT EXISTS idx_incidents_type ON incidents (type);
CREATE INDEX IF NOT EXISTS idx_incidents_severity ON incidents (severity);
"""


@contextmanager
def get_connection(path: Path | None = None) -> Iterator[sqlite3.Connection]:
    target = db_path() if path is None else path
    target.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(target))
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA journal_mode=WAL;")
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(path: Path | None = None) -> None:
    with get_connection(path) as conn:
        conn.executescript(SCHEMA_SQL)


def check_db_ok(path: Path | None = None) -> bool:
    try:
        with get_connection(path) as conn:
            conn.execute("SELECT 1").fetchone()
        return True
    except (sqlite3.Error, OSError):
        return False
