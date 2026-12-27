import sys
import os

sys.path.insert(0, os.path.dirname(__file__))

from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from app.database import Base
from app.models import User
from app.auth import get_password_hash

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./armitage.db")

def main():
    engine = create_engine(DATABASE_URL)
    Base.metadata.create_all(bind=engine)

    with Session(engine) as db:
        existing = db.query(User).filter(User.username == "admin").first()
        if existing:
            print("Admin user already exists.")
            return

        admin = User(
            username="admin",
            hashed_password=get_password_hash("admin123"),
            role="admin",
            is_active=True,
        )
        db.add(admin)
        db.commit()
        print("Admin user created: username=admin, password=admin123")
        print("WARNING: Change this password after first login.")

if __name__ == "__main__":
    main()
