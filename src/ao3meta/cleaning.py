"""按输出契约清洗解析器原始字典，不推测缺失值。"""

from __future__ import annotations

import re
import unicodedata
from collections.abc import Mapping
from datetime import date, datetime

from .schema import COUNT_FIELDS, FIELDS, LIST_FIELDS

# normalize 输出的白名单字段：去掉由 schema.build 生成的 extracted_at。
OUTPUT_FIELDS = tuple(name for name in FIELDS if name != "extracted_at")

_IDENTITY_FIELDS = ("work_id", "source_url")
_TEXT_FIELDS = ("title", "rating", "language", "summary")
_DATE_FIELDS = ("published_date", "updated_date", "completed_date")

_WHITESPACE = re.compile(r"\s+")
# 非负整数：纯数字或规范的千位逗号分组。
_COUNT = re.compile(r"[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+", re.ASCII)
_ISO_DATE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", re.ASCII)
_UNKNOWN = "?"


def _text(value: object) -> str | None:
    """NFC 规范化并压缩空白；空串与 None 视为缺失。"""
    if not isinstance(value, str):
        return None
    text = _WHITESPACE.sub(" ", unicodedata.normalize("NFC", value)).strip()
    return text or None


def _identity(name: str, value: object) -> str | None:
    """保留 work_id 与 source_url 供 schema.build 校验，此处只做文本规范化。"""
    if name == "work_id" and isinstance(value, int) and not isinstance(value, bool):
        value = str(value)
    return _text(value)


def _clean_list(value: object) -> list[str] | None:
    """按源顺序稳定去重；字符串视为单条目，不按逗号拆分标签。"""
    if value is None:
        return None
    if isinstance(value, str):
        items: list[object] | tuple[object, ...] = [value]
    elif isinstance(value, (list, tuple)):
        items = value
    else:
        return None
    result: list[str] = []
    seen: set[str] = set()
    for item in items:
        text = _text(item)
        if text is not None and text not in seen:
            seen.add(text)
            result.append(text)
    return result or None


def _count(value: object) -> int | None:
    """非负整数；字符串允许千位逗号，负数、小数与非法文本返回 None。"""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value if value >= 0 else None
    if isinstance(value, str):
        text = unicodedata.normalize("NFC", value).strip()
        if not _COUNT.fullmatch(text):
            return None
        return int(text.replace(",", ""))
    return None


def _unknown_marker(value: object) -> bool:
    """判断是否为显式未知标记 ?。"""
    return isinstance(value, str) and _text(value) == _UNKNOWN


def _date(value: object) -> str | None:
    """严格校验 YYYY-MM-DD 真实日历日期并返回规范 ISO 日期。"""
    if isinstance(value, datetime):
        return value.date().isoformat()
    if isinstance(value, date):
        return value.isoformat()
    if not isinstance(value, str):
        return None
    text = unicodedata.normalize("NFC", value).strip()
    if not _ISO_DATE.fullmatch(text):
        return None
    try:
        return date.fromisoformat(text).isoformat()
    except ValueError:
        return None


def _completed(
    raw_value: object,
    current_raw: object,
    total_raw: object,
    current: int | None,
    total: int | None,
    completed_date: str | None,
) -> bool | None:
    """保留显式布尔值；否则依次按完成日期、? 标记与已知章节数推断。"""
    if isinstance(raw_value, bool):
        return raw_value
    if completed_date is not None:
        return True
    if _unknown_marker(raw_value) or _unknown_marker(current_raw) or _unknown_marker(total_raw):
        return False
    if total is not None and current is not None and total > 0 and current <= total:
        return current == total
    return None


def normalize(raw: dict | None = None) -> dict:
    """清洗原始解析字典；只输出契约字段，缺失为 None，不生成 extracted_at。"""
    if raw is None:
        raw = {}
    if not isinstance(raw, Mapping):
        raise TypeError("raw must be a mapping or None")

    # 预先计算章节与完成日期，供 completed 推断复用。
    current = _count(raw.get("chapters_current"))
    total = _count(raw.get("chapters_total"))
    completed_date = _date(raw.get("completed_date"))

    cleaned: dict[str, object] = {}
    for name in OUTPUT_FIELDS:
        value = raw.get(name)
        if name == "completed":
            cleaned[name] = _completed(
                value,
                raw.get("chapters_current"),
                raw.get("chapters_total"),
                current,
                total,
                completed_date,
            )
        elif name in _IDENTITY_FIELDS:
            cleaned[name] = _identity(name, value)
        elif name in _TEXT_FIELDS:
            cleaned[name] = _text(value)
        elif name in LIST_FIELDS:
            cleaned[name] = _clean_list(value)
        elif name in _DATE_FIELDS:
            cleaned[name] = _date(value)
        elif name in COUNT_FIELDS:
            cleaned[name] = _count(value)
        else:  # pragma: no cover - schema 字段分类完备时不会到达
            raise AssertionError(name)
    return cleaned
