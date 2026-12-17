"""离线批处理。按文件识别来源，逐卡隔离错误，最后按作品合并。"""

import logging
import os
from dataclasses import dataclass, field
from pathlib import Path

from bs4 import BeautifulSoup

from .cleaning import normalize
from .epub_parser import parse_epub
from .exchange import from_exchange, read_json
from .html_parser import parse_work
from .listing import parse_listing
from .prefix import read_prefix
from .quality import Snapshot, issues, merge_snapshots
from .schema import Metadata, build

LOG = logging.getLogger(__name__)
EXTENSIONS = {".htm", ".html", ".epub"}
LISTINGS = {"fandom", "search"}


def read_records(path: Path) -> tuple[str, list[dict | None]]:
    """每个列表项保留原始序号，None 表示无法识别的卡片。"""
    suffix = path.suffix.lower()
    if suffix not in EXTENSIONS or path.is_symlink() or not path.is_file():
        raise ValueError("unsupported input")
    if suffix == ".epub":
        return "epub", [parse_epub(path)]
    with path.open("rb") as stream:
        data = read_prefix(stream)
    listing = parse_listing(data)
    if listing is not None:
        return listing
    kind, raw = parse_work(data)
    return kind, [raw]


def extract_file(path: Path) -> Metadata:
    """保留单篇 API，拒绝悄悄丢掉同页的其余作品。列表用 process([path])。"""
    kind, rows = read_records(path)
    if kind in LISTINGS:
        raise ValueError("use process for listings")
    return build(normalize(rows[0]))


@dataclass
class Batch:
    snapshots: list[Snapshot] = field(default_factory=list)
    rows: list[Metadata] = field(default_factory=list)
    failed: int = 0
    duplicates: int = 0
    warnings: int = 0
    files: int = 0
    cards: int = 0
    skipped_resources: int = 0
    provenance: list[dict] = field(default_factory=list)
    errors: list[dict] = field(default_factory=list)

    def add(self, record: Metadata, number: int, audit: dict | None = None) -> None:
        problems = issues(record)
        if audit is not None:
            sources = audit["sources"]
            if all(s["kind"] in LISTINGS for s in sources):
                # 列表通常只标注更新时间，不能因此报告作品缺少发布日期。
                problems = [p for p in problems if p != "missing_published_date"]
            problems.extend("conflict_" + k for k in audit["conflicts"])
            problems.extend(w for s in sources for w in s["warnings"])
            problems = list(dict.fromkeys(problems))
            audit["warnings"] = problems
            self.provenance.append(audit)
        if problems:
            LOG.warning("item %d: %s", number, ", ".join(problems))
            self.warnings += 1
        self.rows.append(record)

    def error(self, number: int | None, card: int | None, exc: Exception) -> None:
        self.failed += 1
        self.errors.append(dict(file=number, card=card, error=type(exc).__name__))
        LOG.error("file=%s card=%s: %s", number, card, type(exc).__name__)

    def scan_error(self, exc: OSError) -> None:
        self.error(None, None, exc)


def _browser_resource(path: Path) -> bool:
    """只跳过浏览器资源目录中没有可见内容的小型脚本页。"""
    if not (path.parent.name.lower().endswith("_files")
            and path.name.lower() == "saved_resource.html"):
        return False
    try:
        with path.open("rb") as stream:
            data = stream.read(8193)
        if len(data) > 8192:
            return False
        fragment = BeautifulSoup(data.decode("utf-8-sig"), "html.parser")
        return fragment.script is not None and not fragment.get_text(strip=True)
    except (OSError, ValueError):
        return False


def _paths(inputs: list[Path], batch: Batch):
    for path in inputs:
        if not path.is_dir() or path.is_symlink():
            yield path
            continue
        for root, dirs, names in os.walk(path, onerror=batch.scan_error):
            dirs.sort()
            for name in sorted(names):
                candidate = Path(root) / name
                if candidate.suffix.lower() not in EXTENSIONS or candidate.is_symlink():
                    continue
                # 浏览器“完整网页”生成的辅助 iframe，不能把整个子目录一概丢弃。
                if _browser_resource(candidate):
                    batch.skipped_resources += 1
                    continue
                yield candidate


def process(inputs: list[Path], *, allow_json: bool = False) -> Batch:
    batch = Batch()
    snapshots = batch.snapshots
    for number, path in enumerate(_paths(inputs, batch), 1):
        batch.files += 1
        try:
            mtime = path.stat().st_mtime_ns
            if allow_json and path.suffix.lower() == ".json" and not path.is_symlink():
                kind, rows = "json", read_json(path)
            else:
                kind, rows = read_records(path)
            if not rows:
                raise ValueError("empty listing")
        except Exception as exc:
            batch.error(number, None, exc)
            continue
        listing = kind in LISTINGS
        if listing:
            batch.cards += len(rows)
        for i, raw in enumerate(rows, 1):
            card = i if listing or kind == "json" else None
            try:
                if kind == "json":
                    snapshots.append(from_exchange(raw, number, i))
                    continue
                if raw is None:
                    raise ValueError("invalid card")
                record = build(normalize(raw))
                if listing and not record.work_id:
                    raise ValueError("missing card ID")
                warnings = tuple(raw.get("_warnings", ()))
                snapshots.append(Snapshot(record, kind, number, card, mtime, warnings))
            except Exception as exc:
                batch.error(number, card, exc)
    for n, (record, audit) in enumerate(merge_snapshots(snapshots), 1):
        batch.add(record, n, audit)
    batch.duplicates = len(snapshots) - len(batch.rows)
    return batch
