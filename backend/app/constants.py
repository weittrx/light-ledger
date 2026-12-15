"""Shared domain constants for the ledger API."""

MAX_AMOUNT_CENTS = 100_000_000  # 1,000,000.00 yuan
MAX_NOTE_LENGTH = 100

INCOME_CATEGORIES = (
    "生活费",
    "工资",
    "兼职",
    "奖学金",
    "其他收入",
)

EXPENSE_CATEGORIES = (
    "餐饮",
    "交通",
    "购物",
    "学习",
    "娱乐",
    "住房",
    "日用",
    "医疗",
    "其他支出",
)

ALL_CATEGORIES = INCOME_CATEGORIES + EXPENSE_CATEGORIES

