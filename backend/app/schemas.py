"""Pydantic request models and validation rules."""

from __future__ import annotations

import re
from datetime import date
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, StrictInt, field_validator, model_validator

from .constants import (
    EXPENSE_CATEGORIES,
    INCOME_CATEGORIES,
    MAX_AMOUNT_CENTS,
    MAX_NOTE_LENGTH,
)

DATE_PATTERN = re.compile(r"^\d{4}-\d{2}-\d{2}$")


class RegisterRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str = Field(
        min_length=3,
        max_length=20,
        pattern=r"^[A-Za-z0-9_]+$",
        description="3-20位字母、数字或下划线",
    )
    password: str = Field(min_length=6, max_length=32)

    @field_validator("password")
    @classmethod
    def password_must_not_be_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("密码不能全为空格")
        return value


class LoginRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str = Field(min_length=3, max_length=20)
    password: str = Field(min_length=6, max_length=32)


class SettingsUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    monthly_saving_goal_cents: StrictInt = Field(ge=0, le=MAX_AMOUNT_CENTS)
    monthly_expense_limit_cents: StrictInt = Field(ge=0, le=MAX_AMOUNT_CENTS)


class TransactionPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["income", "expense"]
    amount_cents: StrictInt = Field(gt=0, le=MAX_AMOUNT_CENTS)
    category: str = Field(min_length=1, max_length=20)
    occurred_on: str = Field(min_length=10, max_length=10)
    note: str = Field(default="", max_length=MAX_NOTE_LENGTH)

    @field_validator("occurred_on")
    @classmethod
    def validate_occurred_on(cls, value: str) -> str:
        if not DATE_PATTERN.fullmatch(value):
            raise ValueError("日期格式必须为 YYYY-MM-DD")
        try:
            parsed = date.fromisoformat(value)
        except ValueError as exc:
            raise ValueError("日期不存在") from exc
        if parsed.year < 2000 or parsed.year > 2100:
            raise ValueError("日期超出支持范围")
        return value

    @field_validator("note")
    @classmethod
    def validate_note(cls, value: str) -> str:
        if any(ord(char) < 32 and char not in ("\n", "\t") for char in value):
            raise ValueError("备注包含非法控制字符")
        return value.strip()

    @model_validator(mode="after")
    def validate_category_matches_type(self) -> "TransactionPayload":
        allowed = (
            INCOME_CATEGORIES if self.type == "income" else EXPENSE_CATEGORIES
        )
        if self.category not in allowed:
            raise ValueError("分类与收支类型不匹配")
        return self

