"""按 FIELDS 白名单导出 JSON 与 CSV，不输出正文或未识别字段。"""

from __future__ import annotations

import csv
import json
from collections.abc import Mapping
from pathlib import Path

from .schema import FIELDS, LIST_FIELDS

# CSV 公式注入防护：以这些字符开头的单元格前加单引号（文本前缀）。
FORMULA_ESCAPE = "'"
FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def _row_dict(row: object) -> dict:
    """仅读取白名单字段；接受 dict 或带 to_dict() 的 Metadata 等对象。"""
    if isinstance(row, Mapping):
        data = row
    else:
        to_dict = getattr(row, "to_dict", None)
        if not callable(to_dict):
            raise TypeError("row must be a mapping or provide to_dict()")
        data = to_dict()
        if not isinstance(data, Mapping):
            raise TypeError("to_dict() must return a mapping")
    return {name: data.get(name) for name in FIELDS}


def _guard_formula(text: str) -> str:
    """首字符属于公式前缀时加单引号；其余文本原样返回。"""
    if text[:1] in FORMULA_PREFIXES:
        return FORMULA_ESCAPE + text
    return text


def _csv_cell(value: object, field: str) -> str:
    """列表字段写紧凑 JSON 数组，None 写空单元格，其余写文本并防护公式。"""
    if value is None:
        return ""
    if field in LIST_FIELDS and isinstance(value, (list, tuple)):
        text = json.dumps(list(value), ensure_ascii=False, separators=(",", ":"))
    else:
        text = str(value)
    return _guard_formula(text)


def write_json(rows: list[dict], path: Path) -> None:
    """写无 BOM 的 UTF-8 JSON 数组；每行只含 FIELDS 顺序字段。"""
    payload = [_row_dict(row) for row in rows]
    with Path(path).open("w", encoding="utf-8", newline="\n") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)
        handle.write("\n")


def write_csv(rows: list[dict], path: Path) -> None:
    """写 UTF-8 BOM CSV；空表也写表头，空值为空单元格，列表为紧凑 JSON。"""
    with Path(path).open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.writer(handle, lineterminator="\n")
        writer.writerow(FIELDS)
        for row in rows:
            data = _row_dict(row)
            writer.writerow([_csv_cell(data[name], name) for name in FIELDS])
