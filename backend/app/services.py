"""Business rules for periods, dashboard summaries, and chart aggregation."""

from __future__ import annotations

import sqlite3
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from typing import Any

from fastapi import HTTPException, status

from .constants import ALL_CATEGORIES


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def round_percent(numerator: int, denominator: int) -> int:
    """Round a percentage with conventional half-up behavior."""
    if denominator == 0:
        return 0
    value = (Decimal(numerator) * Decimal(100) / Decimal(denominator)).quantize(
        Decimal("1"), rounding=ROUND_HALF_UP
    )
    return int(value)


def round_percent_one_decimal(numerator: int, denominator: int) -> float:
    if denominator == 0:
        return 0
    value = (Decimal(numerator) * Decimal(100) / Decimal(denominator)).quantize(
        Decimal("0.1"), rounding=ROUND_HALF_UP
    )
    return float(value)


def parse_anchor(anchor: str | None) -> date:
    """Parse an anchor date, defaulting to today."""
    if anchor is None:
        return date.today()
    if len(anchor) != 10:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="anchor 日期格式必须为 YYYY-MM-DD",
        )
    try:
        parsed = date.fromisoformat(anchor)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="anchor 不是有效日期",
        ) from exc
    if parsed.year < 2000 or parsed.year > 2100:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="anchor 日期超出支持范围",
        )
    return parsed


def period_range(period: str, anchor: date) -> tuple[date, date]:
    """Return inclusive start and end dates for week or month periods."""
    if period == "week":
        start = anchor - timedelta(days=anchor.weekday())
        return start, start + timedelta(days=6)
    if period == "month":
        start = anchor.replace(day=1)
        if start.month == 12:
            next_month = date(start.year + 1, 1, 1)
        else:
            next_month = date(start.year, start.month + 1, 1)
        return start, next_month - timedelta(days=1)
    raise HTTPException(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
        detail="period 仅支持 week 或 month",
    )


def transaction_dict(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "type": row["type"],
        "amount_cents": row["amount_cents"],
        "category": row["category"],
        "occurred_on": row["occurred_on"],
        "note": row["note"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def get_settings_row(db: sqlite3.Connection, user_id: int) -> sqlite3.Row:
    row = db.execute(
        """
        SELECT monthly_saving_goal_cents, monthly_expense_limit_cents, updated_at
        FROM user_settings WHERE user_id = ?
        """,
        (user_id,),
    ).fetchone()
    if row is None:
        now = utc_now_iso()
        with db:
            db.execute(
                """
                INSERT OR IGNORE INTO user_settings (
                    user_id, monthly_saving_goal_cents,
                    monthly_expense_limit_cents, updated_at
                ) VALUES (?, 0, 0, ?)
                """,
                (user_id, now),
            )
        row = db.execute(
            """
            SELECT monthly_saving_goal_cents, monthly_expense_limit_cents, updated_at
            FROM user_settings WHERE user_id = ?
            """,
            (user_id,),
        ).fetchone()
    assert row is not None
    return row


def build_dashboard(
    db: sqlite3.Connection, user_id: int, anchor: date
) -> dict[str, Any]:
    start, end = period_range("month", anchor)
    totals = db.execute(
        """
        SELECT
            COALESCE(SUM(CASE WHEN type = 'income' THEN amount_cents ELSE 0 END), 0)
                AS income_cents,
            COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_cents ELSE 0 END), 0)
                AS expense_cents
        FROM transactions
        WHERE user_id = ? AND occurred_on BETWEEN ? AND ?
        """,
        (user_id, start.isoformat(), end.isoformat()),
    ).fetchone()
    income_cents = int(totals["income_cents"])
    expense_cents = int(totals["expense_cents"])
    balance_cents = income_cents - expense_cents

    settings = get_settings_row(db, user_id)
    target_cents = int(settings["monthly_saving_goal_cents"])
    saved_cents = max(balance_cents, 0)
    if target_cents == 0:
        goal_status = "unset"
        goal_progress = 0
    elif saved_cents >= target_cents:
        goal_status = "achieved"
        goal_progress = 100
    else:
        goal_status = "in_progress"
        goal_progress = round_percent(saved_cents, target_cents)

    limit_cents = int(settings["monthly_expense_limit_cents"])
    remaining_cents = limit_cents - expense_cents
    if limit_cents == 0:
        limit_status = "unset"
        usage_percent = 0
    else:
        usage_percent = round_percent(expense_cents, limit_cents)
        if expense_cents > limit_cents:
            limit_status = "exceeded"
        elif expense_cents * 100 >= limit_cents * 80:
            limit_status = "warning"
        else:
            limit_status = "normal"

    recent_rows = db.execute(
        """
        SELECT * FROM transactions
        WHERE user_id = ?
        ORDER BY occurred_on DESC, id DESC
        LIMIT 5
        """,
        (user_id,),
    ).fetchall()

    return {
        "anchor_date": anchor.isoformat(),
        "month": anchor.strftime("%Y-%m"),
        "month_start": start.isoformat(),
        "month_end": end.isoformat(),
        "income_cents": income_cents,
        "expense_cents": expense_cents,
        "balance_cents": balance_cents,
        "goal": {
            "target_cents": target_cents,
            "saved_cents": saved_cents,
            "progress_percent": goal_progress,
            "status": goal_status,
        },
        "limit": {
            "limit_cents": limit_cents,
            "spent_cents": expense_cents,
            "remaining_cents": remaining_cents,
            "usage_percent": usage_percent,
            "status": limit_status,
        },
        "recent_transactions": [transaction_dict(row) for row in recent_rows],
    }


def build_stats(
    db: sqlite3.Connection,
    user_id: int,
    period: str,
    anchor: date,
) -> dict[str, Any]:
    start, end = period_range(period, anchor)
    start_text = start.isoformat()
    end_text = end.isoformat()

    totals = db.execute(
        """
        SELECT
            COALESCE(SUM(CASE WHEN type = 'income' THEN amount_cents ELSE 0 END), 0)
                AS income_cents,
            COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_cents ELSE 0 END), 0)
                AS expense_cents
        FROM transactions
        WHERE user_id = ? AND occurred_on BETWEEN ? AND ?
        """,
        (user_id, start_text, end_text),
    ).fetchone()
    income_cents = int(totals["income_cents"])
    expense_cents = int(totals["expense_cents"])
    settings = get_settings_row(db, user_id)
    goal_target_cents = int(settings["monthly_saving_goal_cents"])
    expense_limit_cents = int(settings["monthly_expense_limit_cents"])

    daily_rows = db.execute(
        """
        SELECT
            occurred_on,
            COALESCE(SUM(CASE WHEN type = 'income' THEN amount_cents ELSE 0 END), 0)
                AS income_cents,
            COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_cents ELSE 0 END), 0)
                AS expense_cents
        FROM transactions
        WHERE user_id = ? AND occurred_on BETWEEN ? AND ?
        GROUP BY occurred_on
        ORDER BY occurred_on
        """,
        (user_id, start_text, end_text),
    ).fetchall()
    daily_map = {row["occurred_on"]: row for row in daily_rows}

    daily_series: list[dict[str, Any]] = []
    weekday_labels = "一二三四五六日"
    cursor = start
    while cursor <= end:
        key = cursor.isoformat()
        row = daily_map.get(key)
        label = (
            weekday_labels[cursor.weekday()]
            if period == "week"
            else str(cursor.day)
        )
        daily_series.append(
            {
                "date": key,
                "label": label,
                "income_cents": int(row["income_cents"]) if row else 0,
                "expense_cents": int(row["expense_cents"]) if row else 0,
            }
        )
        cursor += timedelta(days=1)

    def category_breakdown(tx_type: str, total_cents: int) -> list[dict[str, Any]]:
        rows = db.execute(
            """
            SELECT category, SUM(amount_cents) AS amount_cents
            FROM transactions
            WHERE user_id = ? AND type = ?
              AND occurred_on BETWEEN ? AND ?
            GROUP BY category
            ORDER BY amount_cents DESC, category ASC
            """,
            (user_id, tx_type, start_text, end_text),
        ).fetchall()
        result: list[dict[str, Any]] = []
        for row in rows:
            amount = int(row["amount_cents"])
            percent = round_percent_one_decimal(amount, total_cents)
            result.append(
                {
                    "category": row["category"],
                    "amount_cents": amount,
                    "percent": percent,
                }
            )
        return result

    return {
        "period": period,
        "anchor_date": anchor.isoformat(),
        "start_date": start_text,
        "end_date": end_text,
        "income_cents": income_cents,
        "expense_cents": expense_cents,
        "balance_cents": income_cents - expense_cents,
        "monthly_saving_goal_cents": goal_target_cents,
        "monthly_expense_limit_cents": expense_limit_cents,
        "daily_series": daily_series,
        "expense_categories": category_breakdown("expense", expense_cents),
        "income_categories": category_breakdown("income", income_cents),
    }


def validate_query_category(category: str | None) -> str | None:
    if category is not None and category not in ALL_CATEGORIES:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="分类不存在",
        )
    return category

