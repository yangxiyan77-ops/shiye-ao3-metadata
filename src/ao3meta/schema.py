"""唯一输出契约。转换时只读取白名单字段，避免附带正文或内部数据。"""

import re
from dataclasses import asdict, dataclass, fields
from datetime import datetime, timezone


@dataclass(slots=True, frozen=True)
class Metadata:
    work_id: str | None = None
    source_url: str | None = None
    title: str | None = None
    authors: list[str] | None = None
    fandoms: list[str] | None = None
    rating: str | None = None
    archive_warnings: list[str] | None = None
    categories: list[str] | None = None
    relationships: list[str] | None = None
    characters: list[str] | None = None
    additional_tags: list[str] | None = None
    language: str | None = None
    published_date: str | None = None
    updated_date: str | None = None
    completed_date: str | None = None
    words: int | None = None
    chapters_current: int | None = None
    chapters_total: int | None = None
    completed: bool | None = None
    series: list[str] | None = None
    summary: str | None = None
    kudos: int | None = None
    hits: int | None = None
    bookmarks: int | None = None
    comments: int | None = None
    extracted_at: str = ""
    collections: list[str] | None = None

    def to_dict(self) -> dict:
        return asdict(self)


FIELDS = tuple(f.name for f in fields(Metadata))
LIST_FIELDS = tuple(f.name for f in fields(Metadata) if f.type == (list[str] | None))
COUNT_FIELDS = tuple(f.name for f in fields(Metadata) if f.type == (int | None))
WORK_URL = re.compile(
    r"https?://(?:www\.)?archiveofourown\.org/works/([1-9][0-9]*)"
    r"(?:/chapters/[0-9]+)?/?(?:[?#].*)?", re.ASCII | re.IGNORECASE
)


def work_id_from_url(url: str) -> str | None:
    match = WORK_URL.fullmatch(url.strip())
    return match[1] if match else None


def canonical(work_id: str) -> str:
    return f"https://archiveofourown.org/works/{work_id}"


def build(clean: dict, requested_id: str | None = None) -> Metadata:
    """只信任作品级标识。标题、作者、文件名不能用来推断同一作品。"""
    data = {key: clean.get(key) for key in FIELDS}
    identity = str(data["work_id"] or "")
    ids = {i for i in (work_id_from_url(data["source_url"] or ""), requested_id,
                        identity if re.fullmatch("[1-9][0-9]*", identity) else None) if i}
    if len(ids) > 1:
        raise ValueError("conflicting work identifiers")
    wid = next(iter(ids), None)
    if not (wid or data["title"]):
        raise ValueError("no work metadata")
    data.update(work_id=wid, source_url=canonical(wid) if wid else None,
                extracted_at=datetime.now(timezone.utc).isoformat(timespec="seconds"))
    return Metadata(**data)
