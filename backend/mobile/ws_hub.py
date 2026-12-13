import asyncio
import threading
from collections import deque
from typing import Any


class MobileWsHub:
    def __init__(self, max_queue_size: int = 64) -> None:
        self._max_queue_size = max_queue_size
        self._lock = threading.Lock()
        self._connections: dict[str, tuple[str, asyncio.AbstractEventLoop, deque[dict[str, Any]], asyncio.Event]] = {}

    def register(
        self,
        worker_id: str,
        jti: str,
        loop: asyncio.AbstractEventLoop,
    ) -> tuple[deque[dict[str, Any]], asyncio.Event]:
        queue: deque[dict[str, Any]] = deque(maxlen=self._max_queue_size)
        wake = asyncio.Event()
        with self._lock:
            self._connections[jti] = (worker_id, loop, queue, wake)
        return queue, wake

    def unregister(self, jti: str) -> None:
        with self._lock:
            self._connections.pop(jti, None)

    def _enqueue(
        self,
        loop: asyncio.AbstractEventLoop,
        queue: deque[dict[str, Any]],
        wake: asyncio.Event,
        frame: dict[str, Any],
    ) -> None:
        queue.append(frame)
        try:
            loop.call_soon_threadsafe(wake.set)
        except RuntimeError:
            pass

    def send_to_worker(self, worker_id: str, frame: dict[str, Any]) -> None:
        with self._lock:
            targets = [
                (loop, queue, wake)
                for wid, loop, queue, wake in self._connections.values()
                if wid == worker_id
            ]
        for loop, queue, wake in targets:
            self._enqueue(loop, queue, wake, frame)

    def send_to_all(self, frame: dict[str, Any], target_workers: set[str] | None = None) -> None:
        with self._lock:
            targets = [
                (loop, queue, wake)
                for wid, loop, queue, wake in self._connections.values()
                if target_workers is None or wid in target_workers
            ]
        for loop, queue, wake in targets:
            self._enqueue(loop, queue, wake, frame)

    def revoke_session(self, worker_id: str, jti: str) -> None:
        with self._lock:
            entry = self._connections.get(jti)
        if entry is None:
            return
        _, loop, queue, wake = entry
        self._enqueue(loop, queue, wake, {"type": "session_revoked", "data": {}})
