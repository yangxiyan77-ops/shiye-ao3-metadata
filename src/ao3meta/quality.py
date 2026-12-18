"""单条记录的质量检查与按作品编号分组的快照合并。"""

from dataclasses import dataclass
from datetime import datetime, timezone

from .schema import FIELDS, Metadata


def issues(row: Metadata) -> list[str]:
    warnings = []
    for name in ("work_id", "title", "authors", "published_date"):
        if not getattr(row, name):
            warnings.append("missing_" + name)
    current, total = row.chapters_current, row.chapters_total
    if total == 0 or current == 0:
        warnings.append("invalid_chapter_count")
    if total and current:
        if current > total:
            warnings.append("chapters_exceed_total")
        elif row.completed is not None and row.completed != (current == total):
            warnings.append("inconsistent_status")
    if row.completed_date and row.completed is False:
        warnings.append("completion_conflict")
    for date in (row.completed_date, row.updated_date):
        if date and row.published_date and date < row.published_date:
            warnings.append("date_before_publication")
            break
    return warnings


@dataclass(frozen=True)
class Snapshot:
    row: Metadata
    kind: str
    file: int
    card: int | None = None
    mtime_ns: int = 0
    warnings: tuple[str, ...] = ()
    legacy_detail: bool = False

    def source(self) -> dict:
        info = dict(file=self.file, card=self.card, kind=self.kind,
                    mtime_ns=self.mtime_ns, extracted_at=self.row.extracted_at,
                    warnings=list(self.warnings))
        if self.legacy_detail:
            info["legacy_schema"] = "1.0"
        return info


def _utc_instant(value: str) -> datetime:
    """按 UTC 瞬间比较采集时间；无效或缺失值排在有效时间之前。"""
    try:
        moment = datetime.fromisoformat(value)
    except (TypeError, ValueError):
        return datetime.min.replace(tzinfo=timezone.utc)
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(timezone.utc)


_ENGAGEMENT = {"hits", "comments", "bookmarks", "kudos"}
_PROGRESS = {"words", "chapters_current", "chapters_total", "completed", "updated_date"}
_TRUST = {"detail": 3, "download": 3, "epub": 2, "fandom": 1, "search": 1}


def _combine(group: list[Snapshot]) -> tuple[Metadata, dict]:
    """来源索引从 0 开始。列表整体选取，避免把不同版本的标签拼在一起。"""
    static, progress, dynamic = [], [], []
    for s in group:
        row = s.row
        trust = _TRUST.get(s.kind, 0)
        # 排序与 exchange.json 和浏览器统一到毫秒，审计仍保留原始纳秒。
        captured_ms = s.mtime_ns // 1_000_000
        score = (trust, -len(issues(row)), sum(getattr(row, k) is not None for k in FIELDS),
                 captured_ms)
        static.append(score)
        progress.append((max(row.updated_date or "", row.completed_date or ""), score))
        # 本地重新解析时间不能证明快照新旧。文件修改时间只作保存时间的近似值。
        dynamic.append((captured_ms, s.kind == "detail", trust))

    selected, data, conflicts = {}, {}, []
    for key in FIELDS:
        if key == "extracted_at":
            continue
        choices = [i for i, s in enumerate(group) if getattr(s.row, key) is not None]
        if not choices:
            continue
        ranks = static
        if key in _ENGAGEMENT:
            ranks = dynamic
        elif key in _PROGRESS:
            ranks = progress
        winner = max(choices, key=ranks.__getitem__)
        selected[key] = winner
        value = getattr(group[winner].row, key)
        data[key] = value
        if any(getattr(group[i].row, key) != value for i in choices):
            conflicts.append(key)

    data["extracted_at"] = max(
        (s.row.extracted_at for s in group), key=_utc_instant
    )
    merged = Metadata(**data)
    return merged, dict(work_id=merged.work_id, sources=[s.source() for s in group],
                        selected=selected, conflicts=conflicts)


def merge_snapshots(snapshots: list[Snapshot]) -> list[tuple[Metadata, dict]]:
    groups: dict[str | int, list[Snapshot]] = {}
    for index, snapshot in enumerate(snapshots):
        # ID 始终是字符串。无 ID 的每条记录独占一个整数键。
        groups.setdefault(snapshot.row.work_id or index, []).append(snapshot)
    return [_combine(group) for group in groups.values()]


def deduplicate(rows: list[Metadata]) -> list[Metadata]:
    """兼容无文件来源的调用，仍只按可靠 ID 合并。"""
    snapshots = [Snapshot(row, "unknown", n) for n, row in enumerate(rows, 1)]
    return [row for row, _ in merge_snapshots(snapshots)]
