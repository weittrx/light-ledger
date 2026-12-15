"""Transaction CRUD and filtered list endpoints."""

from __future__ import annotations

import sqlite3
from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status

from ..constants import ALL_CATEGORIES
from ..db import get_db
from ..dependencies import get_current_user
from ..schemas import TransactionPayload
from ..services import (
    parse_anchor,
    period_range,
    transaction_dict,
    utc_now_iso,
    validate_query_category,
)

router = APIRouter(prefix="/api/transactions", tags=["transactions"])


def _fetch_owned_transaction(
    db: sqlite3.Connection, user_id: int, transaction_id: int
) -> sqlite3.Row:
    row = db.execute(
        "SELECT * FROM transactions WHERE id = ? AND user_id = ?",
        (transaction_id, user_id),
    ).fetchone()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="记录不存在",
        )
    return row


@router.get("")
def list_transactions(
    period: Literal["week", "month", "all"] = Query(default="month"),
    anchor: str | None = Query(default=None),
    tx_type: Literal["income", "expense"] | None = Query(
        default=None, alias="type"
    ),
    category: str | None = Query(default=None, max_length=20),
    user: dict[str, object] = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> dict[str, object]:
    validate_query_category(category)
    clauses = ["user_id = ?"]
    params: list[object] = [int(user["id"])]
    start_text: str | None = None
    end_text: str | None = None
    display_anchor = parse_anchor(anchor)

    if period != "all":
        start, end = period_range(period, display_anchor)
        start_text = start.isoformat()
        end_text = end.isoformat()
        clauses.append("occurred_on BETWEEN ? AND ?")
        params.extend([start_text, end_text])
    if tx_type is not None:
        clauses.append("type = ?")
        params.append(tx_type)
    if category is not None:
        clauses.append("category = ?")
        params.append(category)

    where = " AND ".join(clauses)
    rows = db.execute(
        f"""
        SELECT * FROM transactions
        WHERE {where}
        ORDER BY occurred_on DESC, id DESC
        """,
        params,
    ).fetchall()
    items = [transaction_dict(row) for row in rows]
    income_cents = sum(
        item["amount_cents"] for item in items if item["type"] == "income"
    )
    expense_cents = sum(
        item["amount_cents"] for item in items if item["type"] == "expense"
    )
    return {
        "period": period,
        "anchor_date": display_anchor.isoformat(),
        "start_date": start_text,
        "end_date": end_text,
        "total_count": len(items),
        "income_cents": income_cents,
        "expense_cents": expense_cents,
        "balance_cents": income_cents - expense_cents,
        "items": items,
    }


@router.get("/{transaction_id}")
def get_transaction(
    transaction_id: int,
    user: dict[str, object] = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> dict[str, object]:
    row = _fetch_owned_transaction(db, int(user["id"]), transaction_id)
    return transaction_dict(row)


@router.post("", status_code=status.HTTP_201_CREATED)
def create_transaction(
    payload: TransactionPayload,
    user: dict[str, object] = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> dict[str, object]:
    now = utc_now_iso()
    with db:
        cursor = db.execute(
            """
            INSERT INTO transactions (
                user_id, type, amount_cents, category,
                occurred_on, note, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                int(user["id"]),
                payload.type,
                payload.amount_cents,
                payload.category,
                payload.occurred_on,
                payload.note,
                now,
                now,
            ),
        )
        transaction_id = int(cursor.lastrowid)
    row = _fetch_owned_transaction(db, int(user["id"]), transaction_id)
    return transaction_dict(row)


@router.put("/{transaction_id}")
def update_transaction(
    transaction_id: int,
    payload: TransactionPayload,
    user: dict[str, object] = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> dict[str, object]:
    user_id = int(user["id"])
    _fetch_owned_transaction(db, user_id, transaction_id)
    now = utc_now_iso()
    with db:
        db.execute(
            """
            UPDATE transactions
            SET type = ?, amount_cents = ?, category = ?,
                occurred_on = ?, note = ?, updated_at = ?
            WHERE id = ? AND user_id = ?
            """,
            (
                payload.type,
                payload.amount_cents,
                payload.category,
                payload.occurred_on,
                payload.note,
                now,
                transaction_id,
                user_id,
            ),
        )
    row = _fetch_owned_transaction(db, user_id, transaction_id)
    return transaction_dict(row)


@router.delete("/{transaction_id}")
def delete_transaction(
    transaction_id: int,
    user: dict[str, object] = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> dict[str, object]:
    with db:
        cursor = db.execute(
            "DELETE FROM transactions WHERE id = ? AND user_id = ?",
            (transaction_id, int(user["id"])),
        )
    if cursor.rowcount == 0:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="记录不存在",
        )
    return {"message": "删除成功", "id": transaction_id}

