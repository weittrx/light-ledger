"""Dashboard and weekly/monthly chart aggregation endpoints."""

from __future__ import annotations

import sqlite3
from typing import Literal

from fastapi import APIRouter, Depends, Query

from ..db import get_db
from ..dependencies import get_current_user
from ..services import build_dashboard, build_stats, parse_anchor

router = APIRouter(prefix="/api", tags=["insights"])


@router.get("/dashboard")
def dashboard(
    anchor: str | None = Query(default=None),
    user: dict[str, object] = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> dict[str, object]:
    anchor_date = parse_anchor(anchor)
    return build_dashboard(db, int(user["id"]), anchor_date)


@router.get("/stats")
def stats(
    period: Literal["week", "month"] = Query(default="month"),
    anchor: str | None = Query(default=None),
    user: dict[str, object] = Depends(get_current_user),
    db: sqlite3.Connection = Depends(get_db),
) -> dict[str, object]:
    anchor_date = parse_anchor(anchor)
    return build_stats(db, int(user["id"]), period, anchor_date)

