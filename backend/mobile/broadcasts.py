import threading
import uuid
from datetime import UTC, datetime

from backend.core.models import RiskLevel
from backend.mobile.models import Broadcast


class BroadcastStore:
    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._items: list[Broadcast] = []

    def create(
        self,
        message: str,
        severity: RiskLevel,
        target: str | list[str],
        requires_ack: bool,
    ) -> Broadcast:
        broadcast = Broadcast(
            id=uuid.uuid4().hex[:12],
            ts=datetime.now(UTC),
            message=message,
            severity=severity,
            target="all" if target == "all" else list(target),
            requires_ack=requires_ack,
            acks=[],
        )
        with self._lock:
            self._items.insert(0, broadcast)
        return broadcast

    def list_all(self) -> list[Broadcast]:
        with self._lock:
            return list(self._items)

    def acknowledge(self, broadcast_id: str, worker_id: str) -> Broadcast | None:
        with self._lock:
            for item in self._items:
                if item.id == broadcast_id:
                    if worker_id not in item.acks:
                        item.acks.append(worker_id)
                    return item
        return None

    def pending_for_worker(self, worker_id: str) -> list[Broadcast]:
        with self._lock:
            pending: list[Broadcast] = []
            for item in self._items:
                applies = item.target == "all" or worker_id in item.target
                if applies and item.requires_ack and worker_id not in item.acks:
                    pending.append(item)
            return pending
