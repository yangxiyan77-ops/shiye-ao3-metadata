"""安全解析 AO3 EPUB 元数据：只做有界读取，不解包落盘，不解析章节。"""

from __future__ import annotations

import posixpath
import re
import zipfile
import zlib
from collections.abc import Callable, Mapping
from datetime import datetime
from pathlib import Path
from urllib.parse import unquote
from xml.etree.ElementTree import ParseError

from defusedxml import ElementTree as SafeET
from defusedxml.common import DefusedXmlException

from .schema import COUNT_FIELDS, FIELDS, LIST_FIELDS, canonical, work_id_from_url

__all__ = ["EpubError", "parse_epub", "MAX_CONTAINER_BYTES", "MAX_OPF_BYTES", "MAX_PREFACE_BYTES"]

# 元数据与前言前缀的上限；第一个 spine 的合并前言文件只读其前缀。
MAX_CONTAINER_BYTES = 64 * 1024
MAX_OPF_BYTES = 1024 * 1024
MAX_PREFACE_BYTES = 512 * 1024
MAX_PREFACE_CANDIDATES = 16
MAX_ZIP_ENTRIES = 20000

_CONTRACT_FIELDS = tuple(name for name in FIELDS if name != "extracted_at")
_LIST_FIELDS = frozenset(LIST_FIELDS)
_COUNT_FIELDS = frozenset(COUNT_FIELDS)
_KIND_RANK = {"preface": 0, "combined": 1, "titlepage": 2}

# 仅匹配明确的章节容器或章节标题，用于截掉混入前言文件的正文。
_CHAPTER_MARKERS = re.compile(
    rb"""<(?:div|section|article)\b[^>]*\s(?:id|class)\s*=\s*["'][^"']*"""
    rb"""(?:chapter|storytext|chapters)[^"']*["']"""
    rb"""|<h[1-3]\b[^>]*>\s*chapter\b""",
    re.IGNORECASE,
)
_PREFACE_ANCHOR = re.compile(rb"""\s(?:id|name)\s*=\s*["']preface["']""", re.IGNORECASE)
_PREFATORY_NAME = re.compile(
    r"(?:^|[^a-z0-9])(title[\s_-]?page|preface)(?=$|[^a-z0-9])", re.IGNORECASE
)


class EpubError(ValueError):
    """EPUB 损坏、路径危险或缺少 AO3 元数据证据。"""


def _local_name(tag: object) -> str:
    if not isinstance(tag, str):
        return ""
    return tag.rsplit("}", 1)[-1]


def _children(parent, local: str) -> list:
    if parent is None:
        return []
    return [child for child in list(parent) if _local_name(child.tag) == local]


def _element_text(elem) -> str:
    return " ".join("".join(elem.itertext()).split())


def _safe_archive_name(name: str) -> str:
    """校验并规范化 zip 内路径，拒绝绝对路径、反斜杠、盘符与 .. 穿越。"""
    if not name or "\x00" in name or "\\" in name or ":" in name or name.startswith("/"):
        raise EpubError("unsafe archive entry name")
    parts = [part for part in name.split("/") if part not in ("", ".")]
    if not parts or any(part == ".." for part in parts):
        raise EpubError("archive path traversal")
    return "/".join(parts)


def _resolve_href(opf_path: str, href: str) -> tuple[str, str]:
    raw_href = href.strip()
    if not raw_href:
        raise EpubError("empty manifest href")
    raw_path, _, fragment = raw_href.partition("#")
    raw_path = raw_path.split("?", 1)[0]
    decoded = unquote(raw_path)
    if (
        not decoded
        or "\x00" in decoded
        or "\\" in decoded
        or ":" in decoded
        or decoded.startswith("/")
        or any(part == ".." for part in decoded.split("/"))
    ):
        raise EpubError("unsafe manifest href")
    joined = posixpath.normpath(posixpath.join(posixpath.dirname(opf_path), decoded))
    if joined in ("", ".", "..") or joined.startswith("../") or joined.startswith("/"):
        raise EpubError("manifest href traversal")
    return joined, fragment


def _parse_xml(data: bytes, label: str):
    try:
        return SafeET.fromstring(data, forbid_dtd=True, forbid_entities=True, forbid_external=True)
    except (ParseError, DefusedXmlException, ValueError) as exc:
        raise EpubError(f"malformed {label}") from exc


def _read_bounded(
    zf: zipfile.ZipFile,
    info: zipfile.ZipInfo,
    limit: int,
    label: str,
    *,
    strict: bool,
) -> bytes:
    """读取指定上限的字节；strict 为真时超过上限即拒绝，否则只取有界前缀。"""
    if info.is_dir():
        raise EpubError(f"invalid {label}")
    if info.flag_bits & 0x1:
        raise EpubError(f"encrypted {label}")
    if strict and info.file_size > limit:
        raise EpubError(f"overly large {label}")
    try:
        with zf.open(info) as handle:
            data = handle.read(limit + (1 if strict else 0))
    except (zipfile.BadZipFile, zlib.error, OSError, RuntimeError, NotImplementedError, EOFError, KeyError) as exc:
        raise EpubError(f"damaged {label}") from exc
    if strict and len(data) > limit:
        raise EpubError(f"overly large {label}")
    return data[:limit]


def _index_archive(zf: zipfile.ZipFile) -> dict[str, zipfile.ZipInfo]:
    infos = zf.infolist()
    if len(infos) > MAX_ZIP_ENTRIES:
        raise EpubError("archive has too many entries")
    entries: dict[str, zipfile.ZipInfo] = {}
    for info in infos:
        normalized = _safe_archive_name(info.filename)
        if info.is_dir():
            continue
        if normalized in entries:
            raise EpubError("duplicate archive entry")
        entries[normalized] = info
    return entries


def _ao3_id_from_metadata(value: str, elem=None) -> str | None:
    text = value.strip()
    if not text:
        return None
    wid = work_id_from_url(text)
    if wid:
        return wid
    if re.fullmatch(r"[1-9][0-9]*", text):
        scheme = ""
        if elem is not None:
            for key, val in elem.attrib.items():
                if _local_name(key) == "scheme":
                    scheme = val.strip().lower()
                    break
        # 普通 EPUB 也有纯数字书号，不能把它当成 AO3 作品编号。
        if scheme in {"ao3", "archiveofourown"}:
            return text
    return None


_OPF_DATE = re.compile(
    r"\d{4}-\d{2}-\d{2}"
    r"(?:[T ]\d{2}:\d{2}(?::\d{2}(?:[.,]\d+)?)?(?:Z|[+-]\d{2}:?[0-5]\d)?)?",
    re.ASCII,
)


def _publication_day(text: str) -> str | None:
    """验证完整日期或时间戳，保留源时区的日历日，避免换算 UTC 后跨天。"""
    if not _OPF_DATE.fullmatch(text):
        return None
    try:
        return datetime.fromisoformat(text).date().isoformat()
    except ValueError:
        return None


def _dc_metadata(metadata) -> tuple[dict, list[str]]:
    data: dict[str, object] = {}
    ids: list[str] = []

    titles = [text for text in (_element_text(e) for e in _children(metadata, "title")) if text]
    if titles:
        data["title"] = titles[0]

    creators: list[str] = []
    for elem in _children(metadata, "creator"):
        role = ""
        for key, val in elem.attrib.items():
            if _local_name(key) == "role":
                role = val.strip().lower()
                break
        if role and role not in {"aut", "author"}:
            continue
        text = _element_text(elem)
        if text:
            creators.append(text)
    if creators:
        data["authors"] = creators

    for tag, field in (
        ("language", "language"),
        ("description", "summary"),
    ):
        values = [text for text in (_element_text(e) for e in _children(metadata, tag)) if text]
        if values:
            data[field] = values[0]

    for elem in _children(metadata, "date"):
        event = next((val for key, val in elem.attrib.items()
                      if _local_name(key) == "event"), "publication")
        if event.strip().lower() != "publication":
            continue
        day = _publication_day(_element_text(elem))
        if day is not None:
            data["published_date"] = day
            break

    for tag in ("identifier", "source"):
        for elem in _children(metadata, tag):
            wid = _ao3_id_from_metadata(_element_text(elem), elem)
            if wid:
                ids.append(wid)
    return data, ids


def _is_xhtml(record: dict) -> bool:
    media = record["media"]
    path = record["path"].lower()
    if media in {"application/xhtml+xml", "text/html", "application/html+xml"}:
        return True
    if media and media.startswith(("image/", "audio/", "video/", "font/")):
        return False
    return path.endswith((".xhtml", ".html", ".htm", ".xht"))


def _prefatory_kind(text: str) -> str | None:
    match = _PREFATORY_NAME.search(text or "")
    if not match:
        return None
    return "titlepage" if match.group(1).lower().startswith("title") else "preface"


def _fragment_is_preface(fragment: str) -> bool:
    return bool(re.search(r"(?:^|[^a-z0-9])preface(?=$|[^a-z0-9])", fragment, re.IGNORECASE))


def _strip_chapter_body(data: bytes, start: int = 0) -> bytes:
    marker = _CHAPTER_MARKERS.search(data, max(0, start))
    return data[: marker.start()] if marker else data


def _preface_payload(data: bytes) -> bytes:
    # 前言锚点之后若出现章节标记，立即截断，避免正文进入解析器。
    anchor = _PREFACE_ANCHOR.search(data)
    return _strip_chapter_body(data, anchor.start() if anchor else 0)


def _clean_value(key: str, value: object) -> object | None:
    if key in _LIST_FIELDS:
        if isinstance(value, str):
            items = [value]
        elif isinstance(value, (list, tuple)):
            items = list(value)
        else:
            return None
        cleaned = [item.strip() for item in items if isinstance(item, str) and item.strip()]
        return cleaned or None
    if key == "completed":
        return value if isinstance(value, bool) else None
    if key in _COUNT_FIELDS:
        if isinstance(value, bool):
            return None
        if isinstance(value, int):
            return value
        if isinstance(value, str):
            text = value.strip()
            return text or None
        return None
    if isinstance(value, str):
        text = value.strip()
        return text or None
    return None


def _clean_parsed(parsed: Mapping) -> dict:
    cleaned: dict[str, object] = {}
    for key in _CONTRACT_FIELDS:
        if key in ("work_id", "source_url"):
            continue
        value = _clean_value(key, parsed.get(key))
        if value is not None:
            cleaned[key] = value
    return cleaned


def _present(value: object) -> bool:
    if value is None:
        return False
    if isinstance(value, str):
        return bool(value)
    if isinstance(value, (list, tuple)):
        return bool(value)
    return True


def _resolve_parser(parse_html: Callable[[bytes], Mapping] | None):
    if parse_html is not None:
        return parse_html
    try:
        # 延迟局部导入：便于独立单测注入，并与并行实现的 html_parser 解耦。
        from .html_parser import parse_html as default_parse_html
    except ImportError:
        return None
    return default_parse_html


def _parse_archive(zf: zipfile.ZipFile, parse_html: Callable[[bytes], Mapping] | None) -> dict:
    entries = _index_archive(zf)
    container_info = entries.get("META-INF/container.xml")
    if container_info is None:
        raise EpubError("missing META-INF/container.xml")
    container_data = _read_bounded(
        zf, container_info, MAX_CONTAINER_BYTES, "container.xml", strict=True
    )
    container = _parse_xml(container_data, "container.xml")

    rootfiles = [elem for elem in container.iter() if _local_name(elem.tag) == "rootfile"]
    if not rootfiles:
        raise EpubError("missing package rootfile")
    chosen = next(
        (
            elem
            for elem in rootfiles
            if (elem.get("media-type") or "").strip() == "application/oebps-package+xml"
        ),
        rootfiles[0],
    )
    full_path = (chosen.get("full-path") or "").strip()
    if not full_path:
        raise EpubError("missing package rootfile path")
    opf_path = _safe_archive_name(unquote(full_path))
    opf_info = entries.get(opf_path)
    if opf_info is None:
        raise EpubError("missing package document")
    opf_data = _read_bounded(zf, opf_info, MAX_OPF_BYTES, "OPF metadata", strict=True)
    package = _parse_xml(opf_data, "OPF metadata")

    metadata = next((e for e in package.iter() if _local_name(e.tag) == "metadata"), None)
    if metadata is None:
        raise EpubError("missing OPF metadata")
    manifest = next((e for e in package.iter() if _local_name(e.tag) == "manifest"), None)
    spine = next((e for e in package.iter() if _local_name(e.tag) == "spine"), None)
    guide = next((e for e in package.iter() if _local_name(e.tag) == "guide"), None)

    dc_data, metadata_ids = _dc_metadata(metadata)

    # 读取 manifest，所有 href 均先经过路径安全检查。
    items: dict[str, dict] = {}
    order: list[dict] = []
    if manifest is not None:
        for elem in manifest.iter():
            if _local_name(elem.tag) != "item":
                continue
            href = (elem.get("href") or "").strip()
            if not href:
                raise EpubError("manifest item missing href")
            path, fragment = _resolve_href(opf_path, href)
            record = {
                "id": (elem.get("id") or "").strip(),
                "href": href,
                "path": path,
                "fragment": fragment,
                "media": (elem.get("media-type") or "").strip().lower(),
            }
            if record["id"]:
                if record["id"] in items:
                    raise EpubError("duplicate manifest id")
                items[record["id"]] = record
            order.append(record)

    spine_ids: list[str] = []
    if spine is not None:
        for elem in spine.iter():
            if _local_name(elem.tag) == "itemref":
                idref = (elem.get("idref") or "").strip()
                if idref:
                    spine_ids.append(idref)
    first_spine = next(
        (
            items[idref]
            for idref in spine_ids
            if idref in items
            and _is_xhtml(items[idref])
            and items[idref]["path"] in entries
        ),
        None,
    )

    candidates: list[dict] = []
    seen_paths: dict[str, dict] = {}
    counter = 0

    def add_candidate(
        path: str,
        kind: str,
        *,
        prefix_only: bool,
        data: bytes | None = None,
    ) -> None:
        nonlocal counter
        existing = seen_paths.get(path)
        if existing is not None:
            if _KIND_RANK[kind] < _KIND_RANK[existing["kind"]]:
                existing["kind"] = kind
                existing["rank"] = _KIND_RANK[kind]
            if prefix_only:
                existing["prefix_only"] = True
            if data is not None and existing.get("data") is None:
                existing["data"] = data
            return
        record = {
            "path": path,
            "kind": kind,
            "rank": _KIND_RANK[kind],
            "prefix_only": prefix_only,
            "order": counter,
            "data": data,
        }
        counter += 1
        seen_paths[path] = record
        candidates.append(record)

    for record in order:
        if not _is_xhtml(record) or record["path"] not in entries:
            continue
        kind = _prefatory_kind(posixpath.basename(record["path"]))
        prefix_only = False
        if kind is None:
            kind = _prefatory_kind(record["id"]) or (
                "preface" if _fragment_is_preface(record["fragment"]) else None
            )
            # 非标准文件名（例如 calibre 拆分文件）只读取有界前缀。
            prefix_only = kind is not None
        if kind is not None:
            add_candidate(record["path"], kind, prefix_only=prefix_only)

    if guide is not None:
        for elem in guide.iter():
            if _local_name(elem.tag) != "reference":
                continue
            rtype = (elem.get("type") or "").strip().lower()
            href = (elem.get("href") or "").strip()
            if not href or rtype not in {"preface", "title-page", "titlepage"}:
                continue
            path, fragment = _resolve_href(opf_path, href)
            if path not in entries or not _is_xhtml({"media": "", "path": path}):
                continue
            kind = "titlepage" if rtype.startswith("title") else "preface"
            if _fragment_is_preface(fragment):
                kind = "preface"
            add_candidate(path, kind, prefix_only=True)

    # calibre 常见结构：第一个 spine 文件同时含标题页与 #preface 锚点，正文紧随其后。
    if first_spine is not None:
        path = first_spine["path"]
        existing = seen_paths.get(path)
        need_probe = existing is None or (
            existing["prefix_only"] and existing["kind"] == "titlepage"
        )
        if need_probe:
            probe = _read_bounded(
                zf, entries[path], MAX_PREFACE_BYTES, "prefatory XHTML", strict=False
            )
            if _PREFACE_ANCHOR.search(probe):
                add_candidate(path, "combined", prefix_only=True, data=probe)
            elif existing is not None and existing.get("data") is None:
                existing["data"] = probe

    candidates.sort(key=lambda item: (item["rank"], item["order"]))
    candidates = candidates[:MAX_PREFACE_CANDIDATES]
    parser = _resolve_parser(parse_html) if candidates else None

    parsed_results: list[Mapping] = []
    if parser is not None:
        for candidate in candidates:
            info = entries.get(candidate["path"])
            if info is None:
                continue
            raw = candidate.get("data")
            if raw is None:
                raw = _read_bounded(
                    zf,
                    info,
                    MAX_PREFACE_BYTES,
                    "prefatory XHTML",
                    strict=not candidate["prefix_only"],
                )
            payload = _preface_payload(raw)
            try:
                parsed = parser(payload)
            except ValueError:
                # 单个前言文件不被识别或格式异常时，继续尝试其他候选与 DC 回退。
                continue
            if isinstance(parsed, Mapping):
                parsed_results.append(parsed)

    ids = set(metadata_ids)
    for parsed in parsed_results:
        raw_id = parsed.get("work_id")
        if isinstance(raw_id, bool):
            raw_id = None
        if isinstance(raw_id, int) and raw_id > 0:
            raw_id = str(raw_id)
        if isinstance(raw_id, str):
            raw_id = raw_id.strip()
            if re.fullmatch(r"[1-9][0-9]*", raw_id):
                ids.add(raw_id)
        raw_url = parsed.get("source_url")
        if isinstance(raw_url, str):
            wid = work_id_from_url(raw_url)
            if wid:
                ids.add(wid)

    if len(ids) > 1:
        raise EpubError("conflicting work identifiers")
    work_id = next(iter(ids), None)

    merged: dict[str, object] = {}
    preface_evidence = False
    for parsed in parsed_results:
        cleaned = _clean_parsed(parsed)
        if cleaned:
            preface_evidence = True
        for key, value in cleaned.items():
            if not _present(merged.get(key)):
                merged[key] = value
    for key, value in dc_data.items():
        cleaned = _clean_value(key, value)
        if cleaned is not None and not _present(merged.get(key)):
            merged[key] = cleaned

    if work_id is None and not preface_evidence:
        # 没有任何 AO3 标识或经识别的前言内容，拒绝普通 EPUB。
        raise EpubError("no AO3 metadata evidence")
    if work_id is not None:
        merged["work_id"] = work_id
        merged["source_url"] = canonical(work_id)

    return {key: merged[key] for key in _CONTRACT_FIELDS if key in merged}


def parse_epub(
    path: Path | str,
    *,
    parse_html: Callable[[bytes], Mapping] | None = None,
) -> dict:
    """解析本地 AO3 EPUB，返回契约字段的原始 dict；拒绝损坏、危险或无 AO3 证据的输入。"""
    try:
        with zipfile.ZipFile(Path(path)) as zf:
            return _parse_archive(zf, parse_html)
    except zipfile.BadZipFile as exc:
        raise EpubError("malformed ZIP archive") from exc
    except zipfile.LargeZipFile as exc:
        raise EpubError("unsupported ZIP archive") from exc
