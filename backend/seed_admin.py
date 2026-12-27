import os
import sys

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, BASE_DIR)

try:
    from dotenv import load_dotenv
    load_dotenv(os.path.join(BASE_DIR, ".env"))
except ImportError:
    pass

import bcrypt
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.database import Base
from app.models import User

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./armitage.db")
ADMIN_USERNAME = os.getenv("ADMIN_USERNAME", "admin")
ADMIN_PASSWORD = os.getenv("ADMIN_PASSWORD", "admin123")


def hash_password(password: str) -> str:
    """Hash a password directly with bcrypt (avoids passlib/bcrypt version bugs)."""
    pw_bytes = password.encode("utf-8")[:72]
    return bcrypt.hashpw(pw_bytes, bcrypt.gensalt()).decode("utf-8")


def main():
    engine = create_engine(DATABASE_URL)
    Base.metadata.create_all(bind=engine)

    with Session(engine) as db:
        existing = db.query(User).filter(User.username == ADMIN_USERNAME).first()
        if existing:
            print(f"Admin user '{ADMIN_USERNAME}' already exists.")
            return

        admin = User(
            username=ADMIN_USERNAME,
            hashed_password=hash_password(ADMIN_PASSWORD),
            role="admin",
            is_active=True,
        )
        db.add(admin)
        db.commit()
        print(f"Admin user created: username={ADMIN_USERNAME}, password={ADMIN_PASSWORD}")
        print("WARNING: Change this password after first login.")


if __name__ == "__main__":
    main()
