"""FastAPI application factory and top-level routes."""

from __future__ import annotations

import os
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .db import init_db
from .routers import auth, insights, settings, transactions
from .security import TOKEN_TTL_SECONDS

BACKEND_DIR = Path(__file__).resolve().parent.parent


def create_app(
    db_path: str | Path | None = None,
    jwt_secret: str | None = None,
    token_ttl_seconds: int | None = None,
) -> FastAPI:
    """Build an application instance, allowing isolated paths for tests."""
    resolved_db_path = Path(
        db_path
        or os.getenv(
            "LEDGER_DB_PATH",
            str(BACKEND_DIR / "data" / "ledger.db"),
        )
    )
    resolved_secret = (
        jwt_secret
        or os.getenv("LEDGER_JWT_SECRET")
        or "dev-only-secret-change-before-deployment"
    )
    resolved_ttl = token_ttl_seconds or int(
        os.getenv("LEDGER_TOKEN_TTL_SECONDS", str(TOKEN_TTL_SECONDS))
    )

    app = FastAPI(
        title="轻记账 API",
        description="个人收支记录、储蓄目标、消费红线与周/月统计服务",
        version="1.0.0",
    )
    app.state.db_path = resolved_db_path
    app.state.jwt_secret = resolved_secret
    app.state.token_ttl_seconds = resolved_ttl
    init_db(resolved_db_path)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/health", tags=["system"])
    def health() -> dict[str, str]:
        return {"status": "ok", "service": "light-ledger-api"}

    app.include_router(auth.router)
    app.include_router(settings.router)
    app.include_router(transactions.router)
    app.include_router(insights.router)
    return app


app = create_app()

