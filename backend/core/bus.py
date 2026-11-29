import asyncio
import time
from collections import deque
from typing import Any


class MessageBus:
    def __init__(self, default_queue_size: int = 200, rate_window_seconds: float = 5.0) -> None:
        self._default_queue_size = default_queue_size
        self._rate_window_seconds = rate_window_seconds
        self._subscribers: set[asyncio.Queue[dict[str, Any]]] = set()
        self._total_messages = 0
        self._recent_timestamps: deque[float] = deque()

    def subscribe(self, maxsize: int | None = None) -> asyncio.Queue[dict[str, Any]]:
        size = self._default_queue_size if maxsize is None else maxsize
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=size)
        self._subscribers.add(queue)
        return queue

    def unsubscribe(self, queue: asyncio.Queue[dict[str, Any]]) -> None:
        self._subscribers.discard(queue)

    def publish(self, frame: dict[str, Any]) -> None:
        now = time.monotonic()
        self._total_messages += 1
        self._recent_timestamps.append(now)
        self._prune(now)

        for queue in list(self._subscribers):
            if queue.full():
                try:
                    queue.get_nowait()
                except asyncio.QueueEmpty:
                    pass
            try:
                queue.put_nowait(frame)
            except asyncio.QueueFull:
                pass

    def _prune(self, now: float) -> None:
        cutoff = now - self._rate_window_seconds
        while self._recent_timestamps and self._recent_timestamps[0] < cutoff:
            self._recent_timestamps.popleft()

    @property
    def total_messages(self) -> int:
        return self._total_messages

    def messages_per_sec(self) -> float:
        now = time.monotonic()
        self._prune(now)
        if not self._recent_timestamps:
            return 0.0
        return round(len(self._recent_timestamps) / self._rate_window_seconds, 2)
