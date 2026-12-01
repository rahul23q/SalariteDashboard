import os
from sqlalchemy import create_engine, event
from sqlalchemy.orm import declarative_base, sessionmaker
DATABASE_URL = os.getenv('DATABASE_URL', 'sqlite:///./ats.db')
engine = create_engine(DATABASE_URL, connect_args={'check_same_thread': False})
@event.listens_for(engine, 'connect')
def foreign_keys(connection, _):
    connection.execute('PRAGMA foreign_keys=ON')
SessionLocal = sessionmaker(bind=engine, autoflush=False)
Base = declarative_base()
def get_db():
    with SessionLocal() as db:
        yield db
