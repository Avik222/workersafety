import asyncio
from contextlib import suppress

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from backend.runtime import SiteRuntime

router = APIRouter()


@router.websocket("/mobile/ws")
async def mobile_websocket(websocket: WebSocket, token: str = "") -> None:
    runtime: SiteRuntime = websocket.app.state.runtime
    service = runtime.mobile_service
    session = service.session_store.verify(token)
    if session is None:
        await websocket.close(code=4401)
        return

    await websocket.accept()
    loop = asyncio.get_running_loop()
    queue, wake = service.ws_hub.register(session.worker_id, session.jti, loop)
    service.session_store.touch_heartbeat(session.worker_id)

    try:
        await websocket.send_json(
            {"type": "welcome", "data": {"worker_id": session.worker_id}}
        )
        while True:
            try:
                await asyncio.wait_for(wake.wait(), timeout=5.0)
                wake.clear()
            except TimeoutError:
                service.session_store.touch_heartbeat(session.worker_id)
                await websocket.send_json({"type": "ping", "data": {}})
                continue

            while queue:
                frame = queue.popleft()
                await websocket.send_json(frame)
                if frame.get("type") == "session_revoked":
                    await websocket.close(code=4401)
                    return
    except WebSocketDisconnect:
        pass
    finally:
        service.ws_hub.unregister(session.jti)
        with suppress(Exception):
            await websocket.close()
