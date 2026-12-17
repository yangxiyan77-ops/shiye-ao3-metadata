"""仅接受白名单记录。跨端重放源快照，避免把导入时间当成采集时间。"""
import json
import re
from dataclasses import replace
from datetime import datetime, timezone
from pathlib import Path

from .cleaning import normalize
from .quality import Snapshot
from .schema import COUNT_FIELDS, FIELDS, LIST_FIELDS, build, canonical

VERSION = "1.1"
LEGACY_FIELDS = frozenset(FIELDS[:26])  # 1.0 按原顺序冻结前 26 列
KINDS = {"download", "detail", "epub", "search", "fandom", "import"}


def utc(value: str) -> datetime:
    if not isinstance(value, str) or not re.fullmatch(
        r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]{1,3})?(?:Z|\+00:00)", value
    ):
        raise ValueError("invalid UTC timestamp")
    return datetime.fromisoformat(value)


def _upgrade(item):
    """旧快照只允许缺少合集，保留原始来源与时间，其他错误交给逐条校验。"""
    record = item.get("record") if isinstance(item, dict) else None
    if isinstance(record, dict) and set(record) == LEGACY_FIELDS:
        upgraded = {**item, "record": {**record, "collections": None}}
        if item.get("kind") == "detail":
            upgraded["legacy_schema"] = "1.0"
        return upgraded
    return item


def read_json(path: Path) -> list:
    payload = json.loads(path.read_text(encoding="utf-8-sig"))
    if isinstance(payload, list):
        return [_upgrade(dict(kind="import", captured_at=r.get("extracted_at"), record=r))
                if isinstance(r, dict) else None for r in payload]
    if not isinstance(payload, dict) or payload.get("schema_version") not in ("1.0", VERSION):
        raise ValueError("unsupported schema version")
    if not isinstance(payload.get("snapshots"), list):
        raise ValueError("missing snapshots")
    items = payload["snapshots"]
    return [_upgrade(item) for item in items] if payload["schema_version"] == "1.0" else items


def from_exchange(item: dict, number: int, index: int) -> Snapshot:
    if not isinstance(item, dict) or set(item) - {"legacy_schema"} != {"kind", "captured_at", "record"}:
        raise ValueError("invalid snapshot")
    r = item["record"]
    if item["kind"] not in KINDS or not isinstance(r, dict) or set(r) != set(FIELDS):
        raise ValueError("invalid fields")
    legacy = "legacy_schema" in item
    if legacy and (item["legacy_schema"] != "1.0" or item["kind"] != "detail" or r["collections"] is not None):
        raise ValueError("invalid legacy detail")
    wid = r["work_id"]
    if not isinstance(wid, str) or not re.fullmatch("[1-9][0-9]*", wid) or r["source_url"] != canonical(wid):
        raise ValueError("invalid identity")
    captured = utc(item["captured_at"])
    utc(r["extracted_at"])
    for key, v in r.items():
        if v is None:
            continue
        if key in COUNT_FIELDS:
            valid = type(v) is int and 0 <= v <= 2**53 - 1
        elif key in LIST_FIELDS:
            valid = isinstance(v, list) and all(isinstance(x, str) and x.strip() for x in v)
        elif key == "completed":
            valid = type(v) is bool
        else:
            valid = isinstance(v, str)
        if not valid:
            raise ValueError("invalid field type")
    cleaned = normalize(r)
    if any(r[k] is not None and cleaned[k] is None for k in cleaned):
        raise ValueError("invalid field value")
    row = replace(build(cleaned), extracted_at=r["extracted_at"])
    return Snapshot(row, item["kind"], number, index, round(captured.timestamp()*1000)*1_000_000,
                    legacy_detail=legacy)


def envelope(snapshots: list[Snapshot]) -> dict:
    items = []
    for s in snapshots:
        if not s.row.work_id:
            continue
        saved = datetime.fromtimestamp((s.mtime_ns // 1_000_000)/1000, timezone.utc)
        item = dict(kind=s.kind, captured_at=saved.isoformat(timespec="milliseconds"),
                    record=s.row.to_dict())
        if s.legacy_detail:
            item["legacy_schema"] = "1.0"
        items.append(item)
    return dict(schema_version=VERSION, snapshots=items)
