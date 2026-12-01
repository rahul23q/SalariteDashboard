import asyncio

from fastapi import WebSocket


class ConnectionManager:

    def __init__(self):
        self.active_connections: list[WebSocket] = []
        self.broadcast_lock = asyncio.Lock()

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

    async def broadcast(self, message: dict):

        async with self.broadcast_lock:

            async def send(websocket):
                try:
                    await asyncio.wait_for(
                        websocket.send_json(message),
                        timeout=3
                    )
                except Exception:
                    self.disconnect(websocket)

            await asyncio.gather(
                *[
                    send(websocket)
                    for websocket in self.active_connections.copy()
                ]
            )

    async def notify_state_change(self):
        await self.broadcast({
            "type": "state_updated"
        })


manager = ConnectionManager()