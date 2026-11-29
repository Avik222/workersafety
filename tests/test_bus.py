import asyncio

from backend.core.bus import MessageBus


def test_bus_fan_out_drop_oldest_and_counters() -> None:
    bus = MessageBus(default_queue_size=2, rate_window_seconds=10.0)
    q1 = bus.subscribe()
    q2 = bus.subscribe()

    bus.publish({"type": "state", "data": 1})
    bus.publish({"type": "state", "data": 2})
    bus.publish({"type": "state", "data": 3})

    assert bus.total_messages == 3
    assert bus.messages_per_sec() > 0.0

    items1 = [q1.get_nowait(), q1.get_nowait()]
    items2 = [q2.get_nowait(), q2.get_nowait()]
    assert [i["data"] for i in items1] == [2, 3]
    assert [i["data"] for i in items2] == [2, 3]

    bus.unsubscribe(q1)
    bus.publish({"type": "state", "data": 4})
    assert q1.empty()
    assert q2.get_nowait()["data"] == 4


def test_bus_async_consume() -> None:
    async def _run() -> dict:
        bus = MessageBus()
        q = bus.subscribe()
        bus.publish({"type": "hello", "data": {"ok": True}})
        return await q.get()

    result = asyncio.run(_run())
    assert result == {"type": "hello", "data": {"ok": True}}
