import asyncio

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from backend.common.config import load_config
from backend.runtime import SiteRuntime

router = APIRouter()
ws_path = load_config()["api"]["ws_path"]


@router.websocket(ws_path)
async def stream_ws(websocket: WebSocket) -> None:
    runtime: SiteRuntime = websocket.app.state.runtime
    cfg = runtime.config
    await websocket.accept()
    await websocket.send_json(
        {
            "type": "hello",
            "data": {
                "api_version": "1.0",
                "tick_hz": cfg["simulation"]["tick_hz"],
                "site_id": cfg["simulation"]["site_id"],
            },
        }
    )

    queue = runtime.bus.subscribe()

    async def _send_loop() -> None:
        while True:
            frame = await queue.get()
            await websocket.send_json(frame)

    async def _recv_loop() -> None:
        while True:
            await websocket.receive_text()

    send_task = asyncio.create_task(_send_loop())
    recv_task = asyncio.create_task(_recv_loop())
    try:
        _done, pending = await asyncio.wait(
            {send_task, recv_task},
            return_when=asyncio.FIRST_COMPLETED,
        )
        for task in pending:
            task.cancel()
            try:
                await task
            except (asyncio.CancelledError, WebSocketDisconnect):
                pass
    except WebSocketDisconnect:
        pass
    finally:
        runtime.bus.unsubscribe(queue)
