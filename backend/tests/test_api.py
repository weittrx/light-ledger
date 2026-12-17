"""API, business-rule, validation, and isolation tests."""

from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.main import create_app


@pytest.fixture()
def db_path(tmp_path: Path) -> Path:
    return tmp_path / "ledger-test.db"


@pytest.fixture()
def client(db_path: Path) -> TestClient:
    return TestClient(
        create_app(db_path=db_path, jwt_secret="unit-test-secret", token_ttl_seconds=3600)
    )


def register(
    client: TestClient, username: str = "alice_01", password: str = "secret1"
) -> dict[str, object]:
    response = client.post(
        "/api/auth/register",
        json={"username": username, "password": password},
    )
    assert response.status_code == 201, response.text
    return response.json()


def auth_headers(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def create_transaction(
    client: TestClient,
    token: str,
    *,
    tx_type: str = "expense",
    amount_cents: int = 2000,
    category: str = "餐饮",
    occurred_on: str = "2026-12-15",
    note: str = "",
) -> dict[str, object]:
    response = client.post(
        "/api/transactions",
        headers=auth_headers(token),
        json={
            "type": tx_type,
            "amount_cents": amount_cents,
            "category": category,
            "occurred_on": occurred_on,
            "note": note,
        },
    )
    assert response.status_code == 201, response.text
    return response.json()


def test_health_and_openapi(client: TestClient) -> None:
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json() == {"status": "ok", "service": "light-ledger-api"}

    schema = client.get("/openapi.json")
    assert schema.status_code == 200
    paths = schema.json()["paths"]
    assert "/api/transactions" in paths
    assert "/api/stats" in paths
    assert "/api/dashboard" in paths


def test_register_login_me_and_password_storage(
    client: TestClient, db_path: Path
) -> None:
    registered = register(client)
    assert registered["token_type"] == "bearer"
    assert registered["user"] == {"id": 1, "username": "alice_01"}
    token = registered["token"]

    conn = sqlite3.connect(db_path)
    try:
        row = conn.execute(
            "SELECT username, password_hash FROM users WHERE username = ?",
            ("alice_01",),
        ).fetchone()
    finally:
        conn.close()
    assert row is not None
    assert row[1] != "secret1"
    assert row[1].startswith("pbkdf2_sha256$210000$")
    assert "secret1" not in row[1]

    wrong_login = client.post(
        "/api/auth/login",
        json={"username": "alice_01", "password": "wrong-password"},
    )
    assert wrong_login.status_code == 401
    assert wrong_login.json()["detail"] == "用户名或密码错误"

    login = client.post(
        "/api/auth/login",
        json={"username": "alice_01", "password": "secret1"},
    )
    assert login.status_code == 200
    assert login.json()["user"] == {"id": 1, "username": "alice_01"}

    me = client.get("/api/auth/me", headers=auth_headers(token))
    assert me.status_code == 200
    payload = me.json()
    assert payload["user"]["username"] == "alice_01"
    assert payload["settings"]["monthly_saving_goal_cents"] == 0
    assert payload["settings"]["monthly_expense_limit_cents"] == 0
    assert "password_hash" not in me.text

    duplicate = client.post(
        "/api/auth/register",
        json={"username": "alice_01", "password": "another1"},
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["detail"] == "用户名已存在"


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"username": "", "password": "secret1"},
        {"username": "ab", "password": "secret1"},
        {"username": "bad-name", "password": "secret1"},
        {"username": "<script>", "password": "secret1"},
        {"username": "a" * 21, "password": "secret1"},
        {"username": "alice_01", "password": "12345"},
        {"username": "alice_01", "password": "       "},
        {"username": "alice_01", "password": "x" * 33},
        {"username": "alice_01", "password": "secret1", "extra": True},
    ],
)
def test_register_rejects_invalid_input(client: TestClient, payload: dict) -> None:
    response = client.post("/api/auth/register", json=payload)
    assert response.status_code == 422


def test_auth_rejects_missing_tampered_and_expired_tokens(db_path: Path) -> None:
    client = TestClient(
        create_app(db_path=db_path, jwt_secret="unit-test-secret", token_ttl_seconds=3600)
    )
    register(client)

    no_token = client.get("/api/dashboard")
    assert no_token.status_code == 401
    assert no_token.json()["detail"] == "请先登录"

    tampered = client.get(
        "/api/dashboard",
        headers=auth_headers("not-a-valid-token"),
    )
    assert tampered.status_code == 401

    expired_client = TestClient(
        create_app(
            db_path=db_path,
            jwt_secret="unit-test-secret",
            token_ttl_seconds=-1,
        )
    )
    login = expired_client.post(
        "/api/auth/login",
        json={"username": "alice_01", "password": "secret1"},
    )
    expired_token = login.json()["token"]
    expired = expired_client.get(
        "/api/dashboard",
        headers=auth_headers(expired_token),
    )
    assert expired.status_code == 401
    assert expired.json()["detail"] == "登录状态已失效，请重新登录"


def test_transaction_crud_and_list_filters(client: TestClient) -> None:
    token = register(client)["token"]
    headers = auth_headers(token)

    created = create_transaction(
        client,
        token,
        amount_cents=2580,
        category="餐饮",
        occurred_on="2026-12-15",
        note="  午饭 <script>alert('x') & \"quoted\"  ",
    )
    tx_id = int(created["id"])
    assert created["type"] == "expense"
    assert created["amount_cents"] == 2580
    assert created["note"] == "午饭 <script>alert('x') & \"quoted\""
    assert created["occurred_on"] == "2026-12-15"

    income = create_transaction(
        client,
        token,
        tx_type="income",
        amount_cents=150000,
        category="生活费",
        occurred_on="2026-12-01",
        note="本月生活费",
    )
    assert income["type"] == "income"

    fetched = client.get(f"/api/transactions/{tx_id}", headers=headers)
    assert fetched.status_code == 200
    assert fetched.json() == created

    month = client.get(
        "/api/transactions?period=month&anchor=2026-12-15",
        headers=headers,
    )
    assert month.status_code == 200
    month_payload = month.json()
    assert month_payload["total_count"] == 2
    assert month_payload["income_cents"] == 150000
    assert month_payload["expense_cents"] == 2580
    assert month_payload["balance_cents"] == 147420
    assert [item["id"] for item in month_payload["items"]] == [tx_id, income["id"]]

    filtered = client.get(
        "/api/transactions?period=month&anchor=2026-12-15&type=expense&category=餐饮",
        headers=headers,
    )
    assert filtered.status_code == 200
    assert filtered.json()["total_count"] == 1
    assert filtered.json()["items"][0]["id"] == tx_id

    updated = client.put(
        f"/api/transactions/{tx_id}",
        headers=headers,
        json={
            "type": "expense",
            "amount_cents": 3000,
            "category": "学习",
            "occurred_on": "2026-12-16",
            "note": "购买教材",
        },
    )
    assert updated.status_code == 200
    assert updated.json()["amount_cents"] == 3000
    assert updated.json()["category"] == "学习"
    assert updated.json()["note"] == "购买教材"

    deleted = client.delete(f"/api/transactions/{tx_id}", headers=headers)
    assert deleted.status_code == 200
    assert deleted.json() == {"message": "删除成功", "id": tx_id}

    missing = client.get(f"/api/transactions/{tx_id}", headers=headers)
    assert missing.status_code == 404
    missing_again = client.delete(f"/api/transactions/{tx_id}", headers=headers)
    assert missing_again.status_code == 404


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"type": "expense", "amount_cents": 0, "category": "餐饮", "occurred_on": "2026-12-15"},
        {"type": "expense", "amount_cents": -100, "category": "餐饮", "occurred_on": "2026-12-15"},
        {"type": "expense", "amount_cents": 100.5, "category": "餐饮", "occurred_on": "2026-12-15"},
        {"type": "expense", "amount_cents": "100", "category": "餐饮", "occurred_on": "2026-12-15"},
        {"type": "expense", "amount_cents": 100_000_001, "category": "餐饮", "occurred_on": "2026-12-15"},
        {"type": "expense", "amount_cents": True, "category": "餐饮", "occurred_on": "2026-12-15"},
        {"type": "transfer", "amount_cents": 100, "category": "餐饮", "occurred_on": "2026-12-15"},
        {"type": "income", "amount_cents": 100, "category": "餐饮", "occurred_on": "2026-12-15"},
        {"type": "expense", "amount_cents": 100, "category": "不存在", "occurred_on": "2026-12-15"},
        {"type": "expense", "amount_cents": 100, "category": "餐饮", "occurred_on": "2026/12/15"},
        {"type": "expense", "amount_cents": 100, "category": "餐饮", "occurred_on": "2026-02-30"},
        {"type": "expense", "amount_cents": 100, "category": "餐饮", "occurred_on": "1999-12-31"},
        {"type": "expense", "amount_cents": 100, "category": "餐饮", "occurred_on": "2026-12-15", "note": "x" * 101},
        {"type": "expense", "amount_cents": 100, "category": "餐饮", "occurred_on": "2026-12-15", "note": "bad\u0007note"},
        {"type": "expense", "amount_cents": 100, "category": "餐饮", "occurred_on": "2026-12-15", "extra": 1},
    ],
)
def test_transaction_rejects_invalid_payloads(
    client: TestClient, payload: dict
) -> None:
    token = register(client)["token"]
    response = client.post(
        "/api/transactions",
        headers=auth_headers(token),
        json=payload,
    )
    assert response.status_code == 422


def test_user_data_isolation(client: TestClient) -> None:
    token_a = register(client, "alice_01", "secret1")["token"]
    token_b = register(client, "bob_0002", "secret2")["token"]
    headers_a = auth_headers(token_a)
    headers_b = auth_headers(token_b)

    tx = create_transaction(client, token_a, amount_cents=6600, note="A的隐私记录")
    tx_id = int(tx["id"])

    assert client.get(f"/api/transactions/{tx_id}", headers=headers_b).status_code == 404
    update = client.put(
        f"/api/transactions/{tx_id}",
        headers=headers_b,
        json={
            "type": "expense",
            "amount_cents": 1,
            "category": "餐饮",
            "occurred_on": "2026-12-15",
            "note": "越权修改",
        },
    )
    assert update.status_code == 404
    assert client.delete(f"/api/transactions/{tx_id}", headers=headers_b).status_code == 404

    list_b = client.get(
        "/api/transactions?period=all&anchor=2026-12-15",
        headers=headers_b,
    )
    assert list_b.status_code == 200
    assert list_b.json()["items"] == []
    assert list_b.json()["total_count"] == 0

    dashboard_b = client.get(
        "/api/dashboard?anchor=2026-12-15",
        headers=headers_b,
    )
    assert dashboard_b.json()["expense_cents"] == 0
    assert dashboard_b.json()["recent_transactions"] == []

    still_there = client.get(f"/api/transactions/{tx_id}", headers=headers_a)
    assert still_there.status_code == 200
    assert still_there.json()["note"] == "A的隐私记录"


def test_settings_dashboard_goal_and_limit_states(client: TestClient) -> None:
    token = register(client)["token"]
    headers = auth_headers(token)
    anchor = "2026-12-15"

    initial = client.get(f"/api/dashboard?anchor={anchor}", headers=headers)
    assert initial.status_code == 200
    assert initial.json()["goal"]["status"] == "unset"
    assert initial.json()["limit"]["status"] == "unset"

    saved_settings = client.put(
        "/api/settings",
        headers=headers,
        json={
            "monthly_saving_goal_cents": 100_000,
            "monthly_expense_limit_cents": 50_000,
        },
    )
    assert saved_settings.status_code == 200
    assert saved_settings.json()["monthly_saving_goal_cents"] == 100_000

    create_transaction(
        client,
        token,
        tx_type="income",
        amount_cents=200_000,
        category="生活费",
        occurred_on="2026-12-01",
    )
    create_transaction(
        client,
        token,
        amount_cents=30_000,
        category="购物",
        occurred_on="2026-12-02",
    )
    normal = client.get(f"/api/dashboard?anchor={anchor}", headers=headers).json()
    assert normal["income_cents"] == 200_000
    assert normal["expense_cents"] == 30_000
    assert normal["balance_cents"] == 170_000
    assert normal["goal"] == {
        "target_cents": 100_000,
        "saved_cents": 170_000,
        "progress_percent": 100,
        "status": "achieved",
    }
    assert normal["limit"]["remaining_cents"] == 20_000
    assert normal["limit"]["usage_percent"] == 60
    assert normal["limit"]["status"] == "normal"

    create_transaction(
        client,
        token,
        amount_cents=10_000,
        category="餐饮",
        occurred_on="2026-12-03",
    )
    warning = client.get(f"/api/dashboard?anchor={anchor}", headers=headers).json()
    assert warning["limit"]["usage_percent"] == 80
    assert warning["limit"]["status"] == "warning"
    assert warning["goal"]["progress_percent"] == 100

    create_transaction(
        client,
        token,
        amount_cents=11_000,
        category="学习",
        occurred_on="2026-12-04",
    )
    exceeded = client.get(f"/api/dashboard?anchor={anchor}", headers=headers).json()
    assert exceeded["expense_cents"] == 51_000
    assert exceeded["limit"]["remaining_cents"] == -1_000
    assert exceeded["limit"]["usage_percent"] == 102
    assert exceeded["limit"]["status"] == "exceeded"

    client.put(
        "/api/settings",
        headers=headers,
        json={
            "monthly_saving_goal_cents": 200_000,
            "monthly_expense_limit_cents": 50_000,
        },
    )
    in_progress = client.get(f"/api/dashboard?anchor={anchor}", headers=headers).json()
    assert in_progress["goal"]["saved_cents"] == 149_000
    assert in_progress["goal"]["progress_percent"] == 75
    assert in_progress["goal"]["status"] == "in_progress"


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"monthly_saving_goal_cents": -1, "monthly_expense_limit_cents": 0},
        {"monthly_saving_goal_cents": 0, "monthly_expense_limit_cents": -1},
        {"monthly_saving_goal_cents": "100", "monthly_expense_limit_cents": 0},
        {"monthly_saving_goal_cents": 100_000_001, "monthly_expense_limit_cents": 0},
        {"monthly_saving_goal_cents": 0, "monthly_expense_limit_cents": 0, "x": 1},
    ],
)
def test_settings_rejects_invalid_payloads(client: TestClient, payload: dict) -> None:
    token = register(client)["token"]
    response = client.put(
        "/api/settings",
        headers=auth_headers(token),
        json=payload,
    )
    assert response.status_code == 422


def test_weekly_and_monthly_stats_aggregation(client: TestClient) -> None:
    token = register(client)["token"]
    headers = auth_headers(token)
    settings_response = client.put(
        "/api/settings",
        headers=headers,
        json={
            "monthly_saving_goal_cents": 120_000,
            "monthly_expense_limit_cents": 80_000,
        },
    )
    assert settings_response.status_code == 200

    create_transaction(client, token, tx_type="income", amount_cents=100_000, category="生活费", occurred_on="2026-12-14")
    create_transaction(client, token, amount_cents=1_200, category="餐饮", occurred_on="2026-12-14")
    create_transaction(client, token, amount_cents=800, category="交通", occurred_on="2026-12-15")
    create_transaction(client, token, amount_cents=500, category="餐饮", occurred_on="2026-12-15")
    create_transaction(client, token, amount_cents=1_000, category="购物", occurred_on="2026-12-21")
    create_transaction(client, token, amount_cents=20_000, category="住房", occurred_on="2026-11-30")

    week = client.get(
        "/api/stats?period=week&anchor=2026-12-16",
        headers=headers,
    )
    assert week.status_code == 200
    week_data = week.json()
    assert week_data["start_date"] == "2026-12-14"
    assert week_data["end_date"] == "2026-12-20"
    assert week_data["income_cents"] == 100_000
    assert week_data["expense_cents"] == 2_500
    assert week_data["balance_cents"] == 97_500
    assert week_data["monthly_saving_goal_cents"] == 120_000
    assert week_data["monthly_expense_limit_cents"] == 80_000
    assert len(week_data["daily_series"]) == 7
    assert [point["label"] for point in week_data["daily_series"]] == list("一二三四五六日")
    assert week_data["daily_series"][0]["expense_cents"] == 1_200
    assert week_data["daily_series"][1]["expense_cents"] == 1_300
    assert week_data["daily_series"][2]["expense_cents"] == 0
    assert week_data["expense_categories"] == [
        {"category": "餐饮", "amount_cents": 1_700, "percent": 68.0},
        {"category": "交通", "amount_cents": 800, "percent": 32.0},
    ]

    month = client.get(
        "/api/stats?period=month&anchor=2026-12-16",
        headers=headers,
    )
    assert month.status_code == 200
    month_data = month.json()
    assert month_data["start_date"] == "2026-12-01"
    assert month_data["end_date"] == "2026-12-31"
    assert month_data["income_cents"] == 100_000
    assert month_data["expense_cents"] == 3_500
    assert month_data["monthly_saving_goal_cents"] == 120_000
    assert month_data["monthly_expense_limit_cents"] == 80_000
    assert len(month_data["daily_series"]) == 31
    assert month_data["expense_categories"] == [
        {"category": "餐饮", "amount_cents": 1_700, "percent": 48.6},
        {"category": "购物", "amount_cents": 1_000, "percent": 28.6},
        {"category": "交通", "amount_cents": 800, "percent": 22.9},
    ]

    assert client.get(
        "/api/stats?period=year&anchor=2026-12-16", headers=headers
    ).status_code == 422
    assert client.get(
        "/api/stats?period=month&anchor=2026-02-30", headers=headers
    ).status_code == 422
    assert client.get(
        "/api/transactions?period=month&anchor=2026-12-16&category=不存在",
        headers=headers,
    ).status_code == 422
    assert client.get(
        "/api/transactions?period=month&anchor=2026-12-16&type=transfer",
        headers=headers,
    ).status_code == 422


def test_empty_stats_and_recent_transactions_order(client: TestClient) -> None:
    token = register(client)["token"]
    headers = auth_headers(token)

    empty = client.get(
        "/api/stats?period=month&anchor=2026-12-15",
        headers=headers,
    ).json()
    assert empty["income_cents"] == 0
    assert empty["expense_cents"] == 0
    assert empty["monthly_saving_goal_cents"] == 0
    assert empty["monthly_expense_limit_cents"] == 0
    assert empty["expense_categories"] == []
    assert all(point["expense_cents"] == 0 for point in empty["daily_series"])

    for day, amount in [
        ("2026-12-10", 100),
        ("2026-12-11", 200),
        ("2026-12-12", 300),
        ("2026-12-12", 400),
        ("2026-12-13", 500),
        ("2026-12-09", 600),
    ]:
        create_transaction(
            client,
            token,
            amount_cents=amount,
            occurred_on=day,
        )

    dashboard = client.get(
        "/api/dashboard?anchor=2026-12-15",
        headers=headers,
    ).json()
    recent = dashboard["recent_transactions"]
    assert len(recent) == 5
    assert [(item["occurred_on"], item["amount_cents"]) for item in recent] == [
        ("2026-12-13", 500),
        ("2026-12-12", 400),
        ("2026-12-12", 300),
        ("2026-12-11", 200),
        ("2026-12-10", 100),
    ]

