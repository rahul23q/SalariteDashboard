# Salarite ATS Dashboard

## Local setup (Python 3.11+ and Node 20+)
Terminal 1:
```sh
cd backend
python -m venv .venv
# Windows PowerShell: .venv\Scripts\Activate.ps1
# Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload
```
Terminal 2:
```sh
cd frontend
npm install
npm run dev
```
Open http://localhost:5173. API docs: http://localhost:8000/docs.

## Demo workflow
Employer: add a candidate and assign a task. Switch to Virtual HR to update progress, notes, candidate stage and schedule an interview. Switch back to Employer (or open a second tab) to monitor changes every five seconds. Times are stored in UTC and displayed in local time. Seed data is created only on an empty database.

## Deployment
Push to a Git repository and create a Render Blueprint using render.yaml. The build creates the React bundle and FastAPI serves it on the same origin. Free ephemeral filesystems may lose SQLite data on restart/redeploy; use a persistent disk with DATABASE_URL=sqlite:////path/to/disk/ats.db for durable storage. Verify current hosting plan and build runtime availability.

## Scope and limitations
Demo role switch is not authentication or authorization. Do not expose real candidate data publicly. Add authentication, role-based access control, audit logs, migrations and backups before production. Interview modes and room codes are scheduling metadata only, not live calls or chat. No candidate invitations are sent. Interview status and task completion are managed separately. All tasks belong to a single conceptual Virtual HR team. Polling is not instantaneous.
