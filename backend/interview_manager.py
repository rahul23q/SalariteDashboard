
import asyncio
from fastapi import WebSocket


class InterviewRoomManager:

    def __init__(self):
        self.rooms = {}
        self.lock = asyncio.Lock()

    async def connect(
        self,
        room_code: str,
        websocket: WebSocket
    ):
        await websocket.accept()

        async with self.lock:

            room = self.rooms.setdefault(room_code, [])

            if len(room) >= 2:
                await websocket.send_json({
                    "type": "error",
                    "message": "Interview room is full."
                })

                await websocket.close(code=1008)
                return False

            room.append(websocket)

            await websocket.send_json({
                "type": "joined",
                "participants": len(room)
            })

            if len(room) == 2:

                for index, participant in enumerate(room):

                    await participant.send_json({
                        "type": "ready",
                        "initiator": index == 0
                    })

            return True

    async def relay(
        self,
        room_code: str,
        sender: WebSocket,
        message: dict
    ):

        async with self.lock:

            participants = self.rooms.get(
                room_code, []
            ).copy()

            for participant in participants:

                if participant != sender:

                    try:
                        await asyncio.wait_for(
                            participant.send_json(message),
                            timeout=3
                        )
                    except Exception:
                        pass

    async def disconnect(
        self,
        room_code: str,
        websocket: WebSocket
    ):

        async with self.lock:

            room = self.rooms.get(room_code, [])

            if websocket in room:
                room.remove(websocket)

            if not room:
                self.rooms.pop(room_code, None)
                return

            for participant in room:

                try:
                    await participant.send_json({
                        "type": "participant_left"
                    })
                except Exception:
                    pass


interview_manager = InterviewRoomManager()
