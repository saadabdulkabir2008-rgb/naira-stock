import os

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker


class Base(DeclarativeBase):
    pass


DATABASE_URL = os.getenv("NAIRASTOCK_DATABASE_URL", "sqlite:///./nairastock_demo.db")
engine = create_engine(
    DATABASE_URL,
    connect_args={"check_same_thread": False} if DATABASE_URL.startswith("sqlite:") else {},
)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)


def initialize_database():
    Base.metadata.create_all(bind=engine)
    inspector = inspect(engine)
    with engine.begin() as connection:
        enrolment_columns = {column["name"] for column in inspector.get_columns("enrolments")}
        if "package" not in enrolment_columns:
            connection.execute(text("ALTER TABLE enrolments ADD COLUMN package VARCHAR(20) NOT NULL DEFAULT 'Standard'"))
        lesson_columns = {column["name"] for column in inspector.get_columns("lessons")}
        if "module_id" not in lesson_columns:
            connection.execute(text("ALTER TABLE lessons ADD COLUMN module_id INTEGER"))
        if "order_index" not in lesson_columns:
            connection.execute(text("ALTER TABLE lessons ADD COLUMN order_index INTEGER NOT NULL DEFAULT 0"))


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
