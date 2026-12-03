
from contextlib import asynccontextmanager
from datetime import timezone
from typing import Literal
from uuid import uuid4
from pathlib import Path
from datetime import datetime
from interview_manager import interview_manager
from database import SessionLocal

from fastapi import (
    FastAPI,
    Depends,
    HTTPException,
    WebSocket,
    WebSocketDisconnect,
    BackgroundTasks,
)

from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from pydantic import BaseModel, Field, AwareDatetime
from sqlalchemy.orm import Session

from database import Base, engine, get_db
from models import Candidate, HRTask, Interview, now
from websocket_manager import manager


# ==========================================
# APPLICATION STARTUP
# ==========================================

@asynccontextmanager
async def lifespan(app: FastAPI):

    Base.metadata.create_all(bind=engine)

    print("Salarite ATS backend started.")
    print("Database initialized successfully.")

    yield


app = FastAPI(
    title="Salarite ATS Dashboard",
    version="2.0.0",
    lifespan=lifespan
)


# ==========================================
# CORS CONFIGURATION
# ==========================================

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_methods=["*"],
    allow_headers=["*"],
)


# ==========================================
# VALIDATION TYPES
# ==========================================

Stage = Literal[
    "Applied",
    "Screening",
    "Interviewing",
    "Offer"
]

Status = Literal[
    "Pending",
    "In Progress",
    "Interview Scheduled",
    "Completed"
]

Priority = Literal[
    "Low",
    "Medium",
    "High"
]

InterviewMode = Literal[
    "Voice",
    "Video",
    "Chat"
]


# ==========================================
# PYDANTIC SCHEMAS
# ==========================================

class CandidateInput(BaseModel):

    name: str = Field(
        min_length=1,
        max_length=120
    )

    role: str = Field(
        min_length=1,
        max_length=120
    )

    stage: Stage = "Applied"


class TaskInput(BaseModel):

    title: str = Field(
        min_length=1,
        max_length=150
    )

    description: str = Field(
        min_length=1,
        max_length=5000
    )

    priority: Priority = "Medium"

    candidate_id: int


class TaskUpdate(BaseModel):

    status: Status

    progress: int = Field(
        ge=0,
        le=100
    )

    vhr_notes: str = Field(
        max_length=5000
    )


class InterviewInput(BaseModel):

    task_id: int

    candidate_id: int | None = None

    mode: InterviewMode

    scheduled_time: AwareDatetime


class StageInput(BaseModel):

    stage: Stage


class InterviewUpdate(BaseModel):

    status: Literal[
        "Scheduled",
        "Completed",
        "Cancelled"
    ]


# ==========================================
# DATABASE HELPER FUNCTIONS
# ==========================================

def get_or_404(db, model, record_id):

    obj = db.get(model, record_id)

    if obj is None:
        raise HTTPException(
            status_code=404,
            detail="Record not found"
        )

    return obj


def save(db, obj):

    db.add(obj)

    try:
        db.commit()
        db.refresh(obj)

    except Exception:
        db.rollback()
        raise

    return obj


# ==========================================
# HEALTH CHECK
# ==========================================

@app.get("/api/health")
def health():

    return {
        "status": "ok"
    }


# ==========================================
# WEBSOCKET ENDPOINT
# ==========================================

@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):

    await manager.connect(websocket)

    try:

        while True:
            await websocket.receive_text()

    except WebSocketDisconnect:
        pass

    finally:
        manager.disconnect(websocket)


# ==========================================
# DASHBOARD STATE
# ==========================================

@app.get("/api/state")
@app.get("/api/dashboard")
def get_state(db: Session = Depends(get_db)):

    candidates = (
        db.query(Candidate)
        .order_by(Candidate.id)
        .all()
    )

    tasks = (
        db.query(HRTask)
        .order_by(HRTask.updated_at.desc())
        .all()
    )

    interviews = (
        db.query(Interview)
        .order_by(Interview.scheduled_time)
        .all()
    )

    # SQLite stores interview times as naive UTC.
    # Attach UTC information for correct browser display.
    interview_data = []

    for interview in interviews:

        scheduled_time = interview.scheduled_time

        if scheduled_time.tzinfo is None:
            scheduled_time = scheduled_time.replace(
                tzinfo=timezone.utc
            )

        interview_data.append({
            "id": interview.id,
            "candidate_id": interview.candidate_id,
            "task_id": interview.task_id,
            "mode": interview.mode,
            "scheduled_time": scheduled_time.isoformat(),
            "room_code": interview.room_code,
            "status": interview.status
        })

    return {
        "candidates": candidates,
        "tasks": tasks,
        "interviews": interview_data
    }


# ==========================================
# CANDIDATE MANAGEMENT
# ==========================================

@app.post("/api/candidates", status_code=201)
def add_candidate(
    data: CandidateInput,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db)
):

    name = data.name.strip()
    role = data.role.strip()

    if not name or not role:
        raise HTTPException(
            status_code=422,
            detail="Candidate name and role are required."
        )

    candidate = Candidate(
        name=name,
        role=role,
        stage=data.stage
    )

    result = save(db, candidate)

    background_tasks.add_task(
        manager.notify_state_change
    )

    return result


@app.patch("/api/candidates/{id}")
def update_candidate_stage(
    id: int,
    data: StageInput,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db)
):

    candidate = get_or_404(
        db,
        Candidate,
        id
    )

    candidate.stage = data.stage

    result = save(db, candidate)

    background_tasks.add_task(
        manager.notify_state_change
    )

    return result


# ==========================================
# EMPLOYER TASK ASSIGNMENT
# ==========================================

@app.post("/api/tasks", status_code=201)
def add_task(
    data: TaskInput,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db)
):

    get_or_404(
        db,
        Candidate,
        data.candidate_id
    )

    if not data.title.strip() or not data.description.strip():
        raise HTTPException(
            status_code=422,
            detail="Task title and description are required."
        )

    task = HRTask(
        title=data.title.strip(),
        description=data.description.strip(),
        priority=data.priority,
        candidate_id=data.candidate_id,
        status="Pending",
        progress=0,
        vhr_notes=""
    )

    result = save(db, task)

    background_tasks.add_task(
        manager.notify_state_change
    )

    return result


# ==========================================
# VIRTUAL HR TASK UPDATES
# ==========================================

@app.patch("/api/tasks/{id}")
def update_task(
    id: int,
    data: TaskUpdate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db)
):

    task = get_or_404(
        db,
        HRTask,
        id
    )

    if (
        (data.status == "Completed")
        !=
        (data.progress == 100)
    ):

        raise HTTPException(
            status_code=422,
            detail="Completed tasks must have 100% progress."
        )

    if data.status == "Interview Scheduled":

        has_interview = any(
            interview.status == "Scheduled"
            for interview in task.interviews
        )

        if not has_interview:
            raise HTTPException(
                status_code=422,
                detail="Schedule an interview first."
            )

    task.status = data.status
    task.progress = data.progress
    task.vhr_notes = data.vhr_notes
    task.updated_at = now()

    # Move an applied candidate into screening
    # when Virtual HR starts working on the task.
    if (
        task.status == "In Progress"
        and task.candidate.stage == "Applied"
    ):
        task.candidate.stage = "Screening"

    result = save(db, task)

    background_tasks.add_task(
        manager.notify_state_change
    )

    return result


# ==========================================
# INTERVIEW SCHEDULING
# ==========================================

@app.post("/api/interviews", status_code=201)
def schedule_interview(
    data: InterviewInput,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db)
):

    task = get_or_404(
        db,
        HRTask,
        data.task_id
    )

    if task.status == "Completed":

        raise HTTPException(
            status_code=409,
            detail="Task is already completed."
        )

    if (
        data.candidate_id is not None
        and data.candidate_id != task.candidate_id
    ):

        raise HTTPException(
            status_code=422,
            detail="Candidate does not match the selected task."
        )

    scheduled_time = (
        data.scheduled_time
        .astimezone(timezone.utc)
        .replace(tzinfo=None)
    )

    if scheduled_time <= now():

        raise HTTPException(
            status_code=422,
            detail="Choose a future interview time."
        )

    interview = Interview(
        task_id=task.id,
        candidate_id=task.candidate_id,
        mode=data.mode,
        scheduled_time=scheduled_time,
        room_code=uuid4().hex,
        status="Scheduled"
    )

    task.status = "Interview Scheduled"

    task.progress = max(
        task.progress,
        75
    )

    task.updated_at = now()

    if task.candidate.stage != "Offer":
        task.candidate.stage = "Interviewing"

    result = save(db, interview)

    background_tasks.add_task(
        manager.notify_state_change
    )

    return result


# ==========================================
# INTERVIEW STATUS UPDATE
# ==========================================

@app.patch("/api/interviews/{id}")
def update_interview_status(
    id: int,
    data: InterviewUpdate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db)
):

    interview = get_or_404(
        db,
        Interview,
        id
    )

    interview.status = data.status

    task = get_or_404(
        db,
        HRTask,
        interview.task_id
    )

    if (
        task.status == "Interview Scheduled"
        and data.status != "Scheduled"
    ):

        other_scheduled = any(
            item.id != interview.id
            and item.status == "Scheduled"
            for item in task.interviews
        )

        if not other_scheduled:
            task.status = "In Progress"

    task.updated_at = now()

    result = save(db, interview)

    background_tasks.add_task(
        manager.notify_state_change
    )

    return result


# ==========================================
# SERVE REACT FRONTEND IN PRODUCTION
# ==========================================

static = (
    Path(__file__).resolve().parent.parent
    / "frontend"
    / "dist"
)

if static.exists():

    app.mount(
        "/",
        StaticFiles(
            directory=static,
            html=True
        ),
        name="frontend"
    )

# ==========================================
# VALIDATE INTERVIEW ROOM
# ==========================================

@app.get("/api/interview-rooms/{room_code}")
def validate_interview_room(
    room_code: str,
    db: Session = Depends(get_db)
):

    interview = (
        db.query(Interview)
        .filter(Interview.room_code == room_code)
        .first()
    )

    if not interview:

        raise HTTPException(
            status_code=404,
            detail="Invalid interview room code."
        )

    if interview.status != "Scheduled":

        raise HTTPException(
            status_code=403,
            detail="This interview is no longer active."
        )

    return {
        "room_code": interview.room_code,
        "mode": interview.mode,
        "status": interview.status,
        "scheduled_time": interview.scheduled_time
    }

# ==========================================
# INTERVIEW COMMUNICATION WEBSOCKET
# ==========================================

@app.websocket("/ws/interview/{room_code}")
async def interview_websocket(
    websocket: WebSocket,
    room_code: str
):

    with SessionLocal() as db:

        interview = (
            db.query(Interview)
            .filter(Interview.room_code == room_code)
            .first()
        )

        if not interview or interview.status != "Scheduled":

            await websocket.close(code=1008)
            return

        mode = interview.mode

    connected = await interview_manager.connect(
        room_code,
        websocket
    )

    if not connected:
        return

    allowed_types = {"chat"}

    if mode in {"Video", "Voice"}:

        allowed_types.update({
            "offer",
            "answer",
            "ice_candidate"
        })

    try:

        while True:

            raw_message = await websocket.receive_text()

            if len(raw_message) > 65536:

                await websocket.close(code=1009)
                break

            try:
                import json
                message = json.loads(raw_message)
            except ValueError:
                continue

            if not isinstance(message, dict):
                continue

            message_type = message.get("type")

            if message_type not in allowed_types:
                continue

            if message_type == "chat":

                content = message.get("message")

                if not isinstance(content, str):
                    continue

                content = content.strip()[:2000]

                if not content:
                    continue

                message = {
                    "type": "chat",
                    "message": content,
                    "timestamp": datetime.now(
                        timezone.utc
                    ).isoformat()
                }

            await interview_manager.relay(
                room_code,
                websocket,
                message
            )

    except WebSocketDisconnect:
        pass

    finally:

        await interview_manager.disconnect(
            room_code,
            websocket
        )