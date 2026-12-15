"""Create or reset a deterministic local demo account with sample transactions."""

from __future__ import annotations

import os
import sqlite3
import sys
from datetime import date, timedelta
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = PROJECT_ROOT / "backend"
sys.path.insert(0, str(BACKEND_DIR))

from app.db import connect, init_db  # noqa: E402
from app.security import hash_password  # noqa: E402
from app.services import utc_now_iso  # noqa: E402

DB_PATH = Path(
    os.getenv("LEDGER_DB_PATH", str(BACKEND_DIR / "data" / "ledger.db"))
)


def date_in_current_month(today: date, days_ago: int) -> str:
    candidate = today - timedelta(days=days_ago)
    if candidate.month != today.month or candidate.year != today.year:
        candidate = today.replace(day=1)
    return candidate.isoformat()


def seed() -> None:
    init_db(DB_PATH)
    conn = connect(DB_PATH)
    try:
        now = utc_now_iso()
        row = conn.execute(
            "SELECT id FROM users WHERE username = ?",
            ("demo01",),
        ).fetchone()
        with conn:
            if row is None:
                cursor = conn.execute(
                    """
                    INSERT INTO users (username, password_hash, created_at)
                    VALUES (?, ?, ?)
                    """,
                    ("demo01", hash_password("demo1234"), now),
                )
                user_id = int(cursor.lastrowid)
            else:
                user_id = int(row["id"])
                conn.execute(
                    "UPDATE users SET password_hash = ? WHERE id = ?",
                    (hash_password("demo1234"), user_id),
                )
                conn.execute(
                    "DELETE FROM transactions WHERE user_id = ?",
                    (user_id,),
                )

            conn.execute(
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
                (user_id, 80_000, 60_000, now),
            )

            today = date.today()
            demo_rows = [
                ("income", 200_000, "生活费", date_in_current_month(today, 13), "本月生活费"),
                ("income", 36_000, "兼职", date_in_current_month(today, 7), "周末兼职"),
                ("expense", 2_850, "餐饮", date_in_current_month(today, 0), "午餐"),
                ("expense", 600, "交通", date_in_current_month(today, 1), "地铁"),
                ("expense", 4_580, "学习", date_in_current_month(today, 2), "练习本与打印"),
                ("expense", 3_600, "餐饮", date_in_current_month(today, 3), "晚餐"),
                ("expense", 12_900, "购物", date_in_current_month(today, 5), "日用品"),
                ("expense", 3_800, "娱乐", date_in_current_month(today, 7), "电影"),
                ("expense", 1_990, "餐饮", date_in_current_month(today, 9), "早餐"),
            ]
            for tx_type, amount, category, occurred_on, note in demo_rows:
                conn.execute(
                    """
                    INSERT INTO transactions (
                        user_id, type, amount_cents, category,
                        occurred_on, note, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        user_id,
                        tx_type,
                        amount,
                        category,
                        occurred_on,
                        note,
                        now,
                        now,
                    ),
                )
    finally:
        conn.close()

    print(f"演示数据已写入: {DB_PATH}")
    print("演示账号: demo01")
    print("演示密码: demo1234")
    print("目标 800.00 元，消费红线 600.00 元，已写入本周期示例流水。")


if __name__ == "__main__":
    seed()

