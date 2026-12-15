"""User goal and expense-limit settings endpoints."""

from __future__ import annotations

import sqlite3

from fastapi import APIRouter, Depends

from ..db import get_db
from ..dependencies import get_current_user
from ..schemas import SettingsUpdate
from ..services import get_settings_row, utc_now_iso

router = APIRouter(prefix="/api/settings", tags=["settings"])


def _settings_payload(row: sqlite3.Row) -> dict[str, object]:
    return {
        "monthly_saving_goal_cents": row["monthly_saving_goal_cents"],
        "monthly_expense_limit_cents": row["monthly_expense_limit_cents"],
        "updated_at": row["updated_at"],
    }


@router.get("")
def get_settings(
    user: dict[str, object] = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> dict[str, object]:
    return _settings_payload(get_settings_row(db, int(user["id"])))


@router.put("")
def update_settings(
    payload: SettingsUpdate,
    user: dict[str, object] = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> dict[str, object]:
    now = utc_now_iso()
    with db:
        db.execute(
            """
            INSERT INTO user_settings (
                user_id, monthly_saving_goal_cents,
                monthly_expense_limit_cents, updated_at
            ) VALUES (?, ?, ?, ?)
            ON CONFLICT(user_id) DO UPDATE SET
                monthly_saving_goal_cents = excluded.monthly_saving_goal_cents,
                monthly_expense_limit_cents = excluded.monthly_expense_limit_cents,
                updated_at = excluded.updated_at
            """,
            (
                int(user["id"]),
                payload.monthly_saving_goal_cents,
                payload.monthly_expense_limit_cents,
                now,
            ),
        )
    return _settings_payload(get_settings_row(db, int(user["id"])))

