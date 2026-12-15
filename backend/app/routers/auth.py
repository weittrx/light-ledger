"""Registration, login, and current-user endpoints."""

from __future__ import annotations

import sqlite3

from fastapi import APIRouter, Depends, HTTPException, Request, status

from ..db import get_db
from ..dependencies import get_current_user
from ..schemas import LoginRequest, RegisterRequest
from ..security import create_access_token, hash_password, verify_password
from ..services import get_settings_row, utc_now_iso

router = APIRouter(prefix="/api/auth", tags=["auth"])


def _auth_response(
    request: Request, user_id: int, username: str
) -> dict[str, object]:
    token = create_access_token(
        user_id=user_id,
        username=username,
        secret=request.app.state.jwt_secret,
        ttl_seconds=request.app.state.token_ttl_seconds,
    )
    return {
        "token": token,
        "token_type": "bearer",
        "expires_in": request.app.state.token_ttl_seconds,
        "user": {"id": user_id, "username": username},
    }


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterRequest,
    request: Request,
    db: sqlite3.Connection = Depends(get_db),
) -> dict[str, object]:
    now = utc_now_iso()
    password_hash = hash_password(payload.password)
    try:
        with db:
            cursor = db.execute(
                """
                INSERT INTO users (username, password_hash, created_at)
                VALUES (?, ?, ?)
                """,
                (payload.username, password_hash, now),
            )
            user_id = int(cursor.lastrowid)
            db.execute(
                """
                INSERT INTO user_settings (
                    user_id, monthly_saving_goal_cents,
                    monthly_expense_limit_cents, updated_at
                ) VALUES (?, 0, 0, ?)
                """,
                (user_id, now),
            )
    except sqlite3.IntegrityError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="用户名已存在",
        ) from exc
    return _auth_response(request, user_id, payload.username)


@router.post("/login")
def login(
    payload: LoginRequest,
    request: Request,
    db: sqlite3.Connection = Depends(get_db),
) -> dict[str, object]:
    row = db.execute(
        "SELECT id, username, password_hash FROM users WHERE username = ?",
        (payload.username,),
    ).fetchone()
    if row is None or not verify_password(payload.password, row["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="用户名或密码错误",
        )
    return _auth_response(request, int(row["id"]), row["username"])


@router.get("/me")
def current_user(
    user: dict[str, object] = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> dict[str, object]:
    settings = get_settings_row(db, int(user["id"]))
    return {
        "user": {
            "id": user["id"],
            "username": user["username"],
            "created_at": user["created_at"],
        },
        "settings": {
            "monthly_saving_goal_cents": settings["monthly_saving_goal_cents"],
            "monthly_expense_limit_cents": settings["monthly_expense_limit_cents"],
            "updated_at": settings["updated_at"],
        },
    }

