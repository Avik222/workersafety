import threading
import time
import uuid
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field

from backend.vision.video.models import (
    VideoJobProgress,
    VideoJobState,
    VideoJobStatus,
    VideoResult,
)


@dataclass
class JobRecord:
    job_id: str
    state: VideoJobState = "queued"
    processed_frames: int = 0
    total_frames: int = 0
    error: str | None = None
    result: VideoResult | None = None
    cancel_event: threading.Event = field(default_factory=threading.Event)
    finished_at: float | None = None


class VideoJobStore:
    def __init__(self, max_concurrent: int, ttl_s: float) -> None:
        self._executor = ThreadPoolExecutor(max_workers=max(1, max_concurrent))
        self._ttl_s = max(1.0, ttl_s)
        self._lock = threading.Lock()
        self._jobs: dict[str, JobRecord] = {}

    def _cleanup_expired_locked(self) -> None:
        now = time.monotonic()
        expired = [
            jid
            for jid, rec in self._jobs.items()
            if rec.finished_at is not None and (now - rec.finished_at) > self._ttl_s
        ]
        for jid in expired:
            del self._jobs[jid]

    def submit(
        self,
        total_frames: int,
        worker_fn: Callable[[JobRecord], VideoResult],
    ) -> str:
        job_id = uuid.uuid4().hex
        record = JobRecord(job_id=job_id, total_frames=total_frames)
        with self._lock:
            self._cleanup_expired_locked()
            self._jobs[job_id] = record

        def _run() -> None:
            with self._lock:
                if record.cancel_event.is_set():
                    record.state = "cancelled"
                    record.finished_at = time.monotonic()
                    return
                record.state = "running"

            try:
                result = worker_fn(record)
            except (RuntimeError, ValueError, OSError, LookupError, TypeError) as exc:
                with self._lock:
                    if record.cancel_event.is_set():
                        record.state = "cancelled"
                        record.result = None
                    else:
                        record.state = "failed"
                        record.error = str(exc)
                    record.finished_at = time.monotonic()
                return

            with self._lock:
                if record.cancel_event.is_set():
                    record.state = "cancelled"
                    record.result = None
                else:
                    record.state = "done"
                    record.result = result
                    record.processed_frames = record.total_frames
                record.finished_at = time.monotonic()

        self._executor.submit(_run)
        return job_id

    def update_progress(self, job_id: str, processed_frames: int, total_frames: int | None = None) -> None:
        with self._lock:
            rec = self._jobs.get(job_id)
            if rec is None:
                return
            rec.processed_frames = processed_frames
            if total_frames is not None:
                rec.total_frames = total_frames

    def get_status(self, job_id: str) -> VideoJobStatus | None:
        with self._lock:
            self._cleanup_expired_locked()
            rec = self._jobs.get(job_id)
            if rec is None:
                return None
            return VideoJobStatus(
                job_id=rec.job_id,
                state=rec.state,
                progress=VideoJobProgress(
                    processed_frames=rec.processed_frames,
                    total_frames=rec.total_frames,
                ),
                error=rec.error,
                result=rec.result,
            )

    def cancel(self, job_id: str) -> bool:
        with self._lock:
            rec = self._jobs.get(job_id)
            if rec is None:
                return False
            rec.cancel_event.set()
            rec.result = None
            if rec.state in ("queued", "running"):
                rec.state = "cancelled"
                rec.finished_at = time.monotonic()
            return True
