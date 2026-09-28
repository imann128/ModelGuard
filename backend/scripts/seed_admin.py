"""One-time bootstrap: create the first Admin user directly via the DB,
since /api/auth/users itself requires an existing Admin token (chicken-and-egg).
Run once per fresh database: `python -m scripts.seed_admin`."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from sqlalchemy import select

from app.core.security import hash_password
from app.db.session import SessionLocal
from app.models.enums import RoleName
from app.models.user import Role, User, UserRole

ADMIN_EMAIL = "admin@modelguard.example"
ADMIN_PASSWORD = "AdminPass123!"

if __name__ == "__main__":
    db = SessionLocal()
    existing = db.scalar(select(User).where(User.email == ADMIN_EMAIL))
    if existing:
        print(f"Admin already exists: {ADMIN_EMAIL}")
    else:
        user = User(name="System Admin", email=ADMIN_EMAIL, password_hash=hash_password(ADMIN_PASSWORD))
        db.add(user)
        db.flush()
        role = db.scalar(select(Role).where(Role.name == RoleName.ADMIN))
        if role is None:
            role = Role(name=RoleName.ADMIN)
            db.add(role)
            db.flush()
        db.add(UserRole(user_id=user.id, role_id=role.id))
        db.commit()
        print(f"Created admin: {ADMIN_EMAIL} / {ADMIN_PASSWORD}")
    db.close()
