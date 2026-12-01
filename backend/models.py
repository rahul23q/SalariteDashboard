from datetime import datetime, timezone
from sqlalchemy import Column, Integer, String, Text, ForeignKey, DateTime, CheckConstraint
from sqlalchemy.orm import relationship
from database import Base

def now(): return datetime.now(timezone.utc).replace(tzinfo=None)
class Candidate(Base):
    __tablename__ = 'candidates'
    id = Column(Integer, primary_key=True)
    name = Column(String(120), nullable=False)
    role = Column(String(120), nullable=False)
    stage = Column(String(30), nullable=False, default='Applied')
    tasks = relationship('HRTask', back_populates='candidate')
    interviews = relationship('Interview', back_populates='candidate')
    __table_args__ = (CheckConstraint("stage IN ('Applied','Screening','Interviewing','Offer')"),)
class HRTask(Base):
    __tablename__ = 'hr_tasks'
    id = Column(Integer, primary_key=True)
    title = Column(String(150), nullable=False)
    description = Column(Text, nullable=False)
    priority = Column(String(10), nullable=False, default='Medium')
    status = Column(String(30), nullable=False, default='Pending')
    progress = Column(Integer, nullable=False, default=0)
    vhr_notes = Column(Text, nullable=False, default='')
    candidate_id = Column(Integer, ForeignKey('candidates.id'), nullable=False)
    updated_at = Column(DateTime, default=now, onupdate=now, nullable=False)
    candidate = relationship('Candidate', back_populates='tasks')
    interviews = relationship('Interview', back_populates='task')
    __table_args__ = (CheckConstraint('progress BETWEEN 0 AND 100'), CheckConstraint("priority IN ('Low','Medium','High')"), CheckConstraint("status IN ('Pending','In Progress','Interview Scheduled','Completed')"))
class Interview(Base):
    __tablename__ = 'interviews'
    id = Column(Integer, primary_key=True)
    candidate_id = Column(Integer, ForeignKey('candidates.id'), nullable=False)
    task_id = Column(Integer, ForeignKey('hr_tasks.id'), nullable=False)
    mode = Column(String(10), nullable=False)
    scheduled_time = Column(DateTime, nullable=False)
    room_code = Column(String(40), unique=True, nullable=False)
    status = Column(String(20), default='Scheduled', nullable=False)
    candidate = relationship('Candidate', back_populates='interviews')
    task = relationship('HRTask', back_populates='interviews')
    __table_args__ = (CheckConstraint("mode IN ('Voice','Video','Chat')"), CheckConstraint("status IN ('Scheduled','Completed','Cancelled')"))
