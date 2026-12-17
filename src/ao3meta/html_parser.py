"""解析 AO3 作品网页与下载前言的 HTML 元数据。"""

from __future__ import annotations

import re

from bs4 import BeautifulSoup, Tag

from .html_common import collection_names, node_text, norm, summary_text, work_id_from_href
from .schema import FIELDS, canonical

_TEXT_WORK_URL_RE = re.compile(
    r"https?://(?:www\.)?archiveofourown\.org/works/([1-9][0-9]*)"
    r"(?:/chapters/[0-9]+)?/?(?:[?#][^\s\"'<>)]*)?"
    r"(?=$|[\s\"'<>),.;])",
    re.IGNORECASE,
)
_DATE_RE = re.compile(r"(?<![0-9])([0-9]{4}-[0-9]{2}-[0-9]{2})(?![0-9])")

# 网页与下载共用的标签名（英文单复数）。
_TAG_LABELS: dict[str, tuple[str, bool]] = {
    "rating": ("rating", False),
    "ratings": ("rating", False),
    "archive warning": ("archive_warnings", True),
    "archive warnings": ("archive_warnings", True),
    "warning": ("archive_warnings", True),
    "warnings": ("archive_warnings", True),
    "fandom": ("fandoms", True),
    "fandoms": ("fandoms", True),
    "relationship": ("relationships", True),
    "relationships": ("relationships", True),
    "character": ("characters", True),
    "characters": ("characters", True),
    "additional tag": ("additional_tags", True),
    "additional tags": ("additional_tags", True),
    "tag": ("additional_tags", True),
    "tags": ("additional_tags", True),
    "freeform": ("additional_tags", True),
    "freeforms": ("additional_tags", True),
    "category": ("categories", True),
    "categories": ("categories", True),
    "language": ("language", False),
    "languages": ("language", False),
    "series": ("series", True),
    "collection": ("collections", True),
    "collections": ("collections", True),
}

# 网页 dl.work.meta 中 dd 的类名到字段的映射。
_WEB_CLASS_FIELDS: tuple[tuple[str, str, bool], ...] = (
    ("rating", "rating", False),
    ("warning", "archive_warnings", True),
    ("warnings", "archive_warnings", True),
    ("fandom", "fandoms", True),
    ("fandoms", "fandoms", True),
    ("category", "categories", True),
    ("categories", "categories", True),
    ("relationship", "relationships", True),
    ("relationships", "relationships", True),
    ("character", "characters", True),
    ("characters", "characters", True),
    ("freeform", "additional_tags", True),
    ("freeforms", "additional_tags", True),
    ("language", "language", False),
    ("series", "series", True),
    ("collection", "collections", True),
    ("collections", "collections", True),
)

_STAT_KEYS = {
    "published",
    "updated",
    "completed",
    "words",
    "chapters",
    "comments",
    "kudos",
    "bookmarks",
    "hits",
}
_COUNT_FIELDS = ("words", "comments", "kudos", "bookmarks", "hits")
_DATE_FIELDS = {
    "published": "published_date",
    "updated": "updated_date",
    "completed": "completed_date",
}
_SUMMARY_LABEL_RE = re.compile(r"^summary\s*:?$", re.IGNORECASE)
_HEADING_NAMES = {"h1", "h2", "h3", "h4", "h5", "h6", "dt", "th", "label"}


def _label_key(text: str) -> str:
    return norm(text).rstrip("：:").strip().casefold()


def _single_id(ids: list[str]) -> str | None:
    # 多个不同 ID 视为身份不明确，不猜测。
    return ids[0] if len(set(ids)) == 1 else None


def _trusted_ids_from_anchors(root: Tag) -> list[str]:
    ids: list[str] = []
    for anchor in root.find_all("a"):
        work_id = work_id_from_href(anchor.get("href"))
        if work_id:
            ids.append(work_id)
    return ids


def _head_work_ids(soup: BeautifulSoup) -> list[str]:
    """只从 head 的 canonical/og:url 读取可信作品 ID。"""
    head = soup.find("head")
    if head is None:
        return []
    ids: list[str] = []
    for link in head.find_all("link"):
        rel = link.get("rel") or []
        if isinstance(rel, str):
            tokens = rel.casefold().split()
        else:
            tokens = [str(token).casefold() for token in rel]
        if "canonical" not in tokens:
            continue
        work_id = work_id_from_href(link.get("href"))
        if work_id:
            ids.append(work_id)
    for meta in head.find_all("meta"):
        prop = meta.get("property")
        if isinstance(prop, str) and prop.strip().casefold() == "og:url":
            work_id = work_id_from_href(meta.get("content"))
            if work_id:
                ids.append(work_id)
    return ids


def _has_blockquote_ancestor(node: Tag, root: Tag | None = None) -> bool:
    """判断节点自身或祖先是否为 blockquote 内用户文本。"""
    current: Tag | None = node
    while isinstance(current, Tag):
        if current.name == "blockquote":
            return True
        if root is not None and current is root:
            return False
        parent = current.parent
        current = parent if isinstance(parent, Tag) else None
    return False


def _text_without_blockquotes(node: Tag) -> str:
    """读取节点文本但忽略任何 blockquote 内的用户文本。"""
    parts: list[str] = []
    for string in node.find_all(string=True):
        parent = string.parent
        blocked = False
        while isinstance(parent, Tag):
            if parent.name == "blockquote":
                blocked = True
                break
            if parent is node:
                break
            parent = parent.parent
        if not blocked:
            parts.append(str(string))
    return norm(" ".join(parts))


def _inside_excluded(
    node: Tag,
    root: Tag,
    *,
    classes: tuple[str, ...] = ("notes",),
    ids: tuple[str, ...] = ("chapters",),
) -> bool:
    """判断节点是否位于指定区域（如 Notes 或章节正文）内。"""
    current: Tag | None = node
    while isinstance(current, Tag):
        node_classes = set(current.get("class") or ())
        if any(name in node_classes for name in classes):
            return True
        if current.get("id") in ids:
            return True
        if current is root:
            return False
        parent = current.parent
        current = parent if isinstance(parent, Tag) else None
    return False


def _tag_values(dd: Tag) -> list[str]:
    anchors = dd.select("a.tag") or dd.find_all("a")
    values: list[str] = []
    for anchor in anchors:
        value = node_text(anchor)
        if value:
            values.append(value)
    if values:
        return values
    raw = node_text(dd)
    if not raw:
        return []
    return [part.strip() for part in raw.split(",") if part.strip()]


def _single_text(dd: Tag) -> str:
    for anchor in dd.find_all("a"):
        value = node_text(anchor)
        if value:
            return value
    return node_text(dd)


def _apply_tag_field(result: dict, field: str, is_list: bool, dd: Tag) -> None:
    if is_list:
        values = collection_names(dd) if field == "collections" else _tag_values(dd)
        if values:
            existing = result.setdefault(field, [])
            existing.extend(value for value in values if value not in existing)
    elif field not in result:
        value = _single_text(dd)
        if value:
            result[field] = value


def _extract_collections_fallback(root: Tag | None, result: dict) -> None:
    """兜底读取前言中的合集区块，跳过摘要、注释、正文和 blockquote。"""
    if root is None or result.get("collections"):
        return
    collected: list[str] = []

    def usable(node: Tag) -> bool:
        if _inside_excluded(
            node, root, classes=("summary", "notes", "endnotes", "userstuff")
        ):
            return False
        return not _has_blockquote_ancestor(node, root)

    def add_nodes(node: Tag) -> None:
        for name in collection_names(node):
            if name not in collected:
                collected.append(name)

    for node in root.find_all(["dd", "ul", "ol", "h5", "div", "section"]):
        classes = {str(name).casefold() for name in (node.get("class") or ())}
        if classes & {"collections", "collection"} and usable(node):
            add_nodes(node)
    for dt in root.find_all("dt"):
        if _label_key(node_text(dt)) not in ("collection", "collections"):
            continue
        if not usable(dt):
            continue
        dd = dt.find_next_sibling("dd")
        if dd is not None and usable(dd):
            add_nodes(dd)
    if collected:
        result["collections"] = collected


def _extract_meta_tags(meta: Tag, result: dict) -> None:
    # 优先按 AO3 网页 dd 类名读取，保持标签顺序。
    for class_name, field, is_list in _WEB_CLASS_FIELDS:
        for dd in meta.find_all("dd", class_=class_name):
            _apply_tag_field(result, field, is_list, dd)
    # 兜底读取 dl 的直接 dt/dd 对，跳过嵌套 stats。
    for dt in meta.find_all("dt"):
        if dt.find_parent("dd") is not None:
            continue
        mapping = _TAG_LABELS.get(_label_key(node_text(dt)))
        if not mapping:
            continue
        field, is_list = mapping
        if field in result:
            continue
        dd = dt.find_next_sibling("dd")
        if dd is not None:
            _apply_tag_field(result, field, is_list, dd)


def _extract_tag_pairs(dl: Tag, result: dict) -> None:
    for dt in dl.find_all("dt"):
        mapping = _TAG_LABELS.get(_label_key(node_text(dt)))
        if not mapping:
            continue
        field, is_list = mapping
        dd = dt.find_next_sibling("dd")
        if dd is None:
            continue
        _apply_tag_field(result, field, is_list, dd)


def _extract_int(value: str) -> int | None:
    match = re.search(r"[0-9][0-9,]*", value)
    if not match:
        return None
    digits = match.group(0).replace(",", "")
    return int(digits) if digits.isdigit() else None


def _extract_date(value: str) -> str | None:
    match = _DATE_RE.search(value)
    return match.group(1) if match else None


def _parse_chapters_token(value: str) -> tuple[int | None, int | None, str]:
    """拆出 chapters_current/chapters_total，并返回完成状态提示。"""
    match = re.search(r"(\d+|\?)\s*/\s*(\d+|\?)", value)
    if not match:
        return None, None, "none"
    current_text, total_text = match.groups()
    current = int(current_text) if current_text.isdigit() else None
    if total_text.isdigit():
        total = int(total_text)
        if current is None:
            return None, total, "none"
        return current, total, "complete" if current == total else "incomplete"
    # 显式 "?" 表示总数未知。
    return current, None, "unknown_total"


def _apply_stat_pair(key: str, value: str, fields: dict) -> str:
    if key in _DATE_FIELDS:
        date = _extract_date(value)
        if date:
            fields.setdefault(_DATE_FIELDS[key], date)
        return "none"
    if key in _COUNT_FIELDS:
        count = _extract_int(value)
        if count is not None:
            fields.setdefault(key, count)
        return "none"
    if key == "chapters":
        current, total, state = _parse_chapters_token(value)
        if current is not None:
            fields.setdefault("chapters_current", current)
        if total is not None:
            fields.setdefault("chapters_total", total)
        return state
    return "none"


def _parse_stats_text(text: str) -> tuple[dict, str]:
    fields: dict = {}
    state = "none"
    for label, field in (
        ("Published", "published_date"),
        ("Updated", "updated_date"),
        ("Completed", "completed_date"),
    ):
        match = re.search(
            rf"\b{label}:\s*({_DATE_RE.pattern})", text, re.IGNORECASE
        )
        if match:
            fields.setdefault(field, match.group(1))
    for label in _COUNT_FIELDS:
        match = re.search(
            rf"\b{label}:\s*([0-9][0-9,]*)", text, re.IGNORECASE
        )
        if match:
            count = _extract_int(match.group(1))
            if count is not None:
                fields.setdefault(label, count)
    match = re.search(
        r"\bChapters?:\s*([0-9?]+\s*(?:/\s*[0-9?]+)?)", text, re.IGNORECASE
    )
    if match:
        current, total, state = _parse_chapters_token(match.group(1))
        if current is not None:
            fields.setdefault("chapters_current", current)
        if total is not None:
            fields.setdefault("chapters_total", total)
    return fields, state


def _extract_stats_container(container: Tag) -> tuple[dict, str]:
    fields: dict = {}
    state = "none"
    # 先读 dt/dd 结构（网页嵌套 dl.stats 或前言的 dl）。
    for dt in container.find_all("dt"):
        key = _label_key(node_text(dt))
        if key not in _STAT_KEYS:
            continue
        dd = dt.find_next_sibling("dd")
        if dd is None:
            continue
        pair_state = _apply_stat_pair(key, _text_without_blockquotes(dd), fields)
        if pair_state != "none":
            state = pair_state
    # 再读单个 Stats 文本，兜底无 dt/dd 的前言格式。
    text_fields, text_state = _parse_stats_text(_text_without_blockquotes(container))
    for key, value in text_fields.items():
        fields.setdefault(key, value)
    if state == "none":
        state = text_state
    return fields, state


def _apply_stats(result: dict, fields: dict, state: str) -> None:
    for key, value in fields.items():
        if value is not None:
            result.setdefault(key, value)
    if "completed" in result:
        return
    if state == "unknown_total":
        result["completed"] = False
    elif state == "complete":
        result["completed"] = True
    elif state == "incomplete":
        result["completed"] = False
    elif result.get("completed_date"):
        result["completed"] = True


def _find_web_stats(meta: Tag) -> Tag | None:
    for dd in meta.find_all("dd"):
        if "stats" in (dd.get("class") or []):
            return dd
    return meta.select_one("dl.stats")


def _valid_download_stats_node(node: Tag, preface: Tag) -> bool:
    if _inside_excluded(node, preface, classes=("summary", "notes")):
        return False
    return not _has_blockquote_ancestor(node, preface)


def _stats_candidate_has_data(node: Tag) -> bool:
    fields, state = _extract_stats_container(node)
    return bool(fields) or state != "none"


def _find_download_stats(preface: Tag) -> Tag | None:
    # 1) 带 stats 类/id 的区块，若落在 dt 上则取紧随的 dd。
    for candidate in preface.select(".stats, #stats"):
        if not _valid_download_stats_node(candidate, preface):
            continue
        if candidate.name == "dt":
            sibling = candidate.find_next_sibling("dd")
            if sibling is None or not _valid_download_stats_node(sibling, preface):
                continue
            candidate = sibling
        if _stats_candidate_has_data(candidate):
            return candidate
    # 2) 实际模板：.meta dl.tags 中无类名的 <dt>Stats:</dt><dd>...</dd>。
    for dt in preface.find_all("dt"):
        if _label_key(node_text(dt)) not in ("stats", "statistics"):
            continue
        if not _valid_download_stats_node(dt, preface):
            continue
        dd = dt.find_next_sibling("dd")
        if dd is None or not _valid_download_stats_node(dd, preface):
            continue
        if _stats_candidate_has_data(dd):
            return dd
    # 3) 兜底：前言中带 Stats 标签的叶子段落，跳过 blockquote 内文本。
    for element in preface.find_all(["p", "div"]):
        if not _valid_download_stats_node(element, preface):
            continue
        if element.find(["div", "p", "dl", "blockquote"]):
            continue
        if re.search(
            r"\b(?:Published|Updated|Completed|Words|Chapters):",
            _text_without_blockquotes(element),
            re.IGNORECASE,
        ):
            return element
    return None


def _find_block_after(label: Tag, stop: Tag) -> Tag | None:
    """从 Summary 标签向后寻找对应的 blockquote，不越过下一个标题。"""
    node: Tag | None = label
    while isinstance(node, Tag) and node is not stop:
        for sibling in node.next_siblings:
            if not isinstance(sibling, Tag):
                continue
            if _inside_excluded(sibling, stop, classes=("notes",), ids=("chapters",)):
                continue
            if sibling.name == "blockquote":
                return sibling
            if sibling.name == "p" and node_text(sibling):
                return None
            if sibling.name in _HEADING_NAMES or "heading" in (
                sibling.get("class") or []
            ):
                return None
            if sibling.name == "dd":
                return sibling.find("blockquote")
            block = sibling.find("blockquote")
            if block is not None:
                return block
        parent = node.parent
        if not isinstance(parent, Tag) or parent is stop:
            return None
        if parent.name in ("body", "html"):
            return None
        node = parent
    return None


def _extract_summary(preface: Tag | None) -> str | None:
    if preface is None:
        return None
    # 1) 明确的 .summary 区块。
    for container in preface.select(".summary"):
        if container.find_parent("blockquote") is not None:
            continue
        if _inside_excluded(
            container, preface, classes=("notes",), ids=("chapters",)
        ):
            continue
        block = container.find("blockquote")
        if block is None:
            body = container.select_one(".userstuff")
            if body is not None:
                block = body
        if block is not None:
            text = summary_text(block)
            if text:
                return text
    # 2) 兜底：Summary 标签后紧跟的 blockquote（不读取 Notes）。
    for element in preface.find_all(
        ["h1", "h2", "h3", "h4", "h5", "h6", "dt", "label", "strong", "b", "p", "span"]
    ):
        if element.find_parent("blockquote") is not None:
            continue
        if not _SUMMARY_LABEL_RE.match(node_text(element)):
            continue
        if _inside_excluded(element, preface, classes=("notes",), ids=("chapters",)):
            continue
        block = _find_block_after(element, preface)
        if block is None:
            continue
        if _inside_excluded(block, preface, classes=("notes",), ids=("chapters",)):
            continue
        text = summary_text(block)
        if text:
            return text
    return None


def _authors_from_byline(byline: Tag | None) -> list[str]:
    if byline is None:
        return []
    names: list[str] = []
    # 赠送对象有时也在署名栏中，优先使用明确标注作者的链接。
    for anchor in byline.select('a[rel~="author"]') or byline.find_all("a"):
        name = node_text(anchor)
        if name and name not in names:
            names.append(name)
    if names:
        return names
    raw = node_text(byline)
    raw = re.sub(r"^(?:by|written by)\s+", "", raw, flags=re.IGNORECASE)
    if not raw:
        return []
    parts = re.split(r"\s*(?:,|&|\band\b)\s*", raw, flags=re.IGNORECASE)
    for part in parts:
        name = part.strip()
        if name and name not in names:
            names.append(name)
    return names


def _first_element(root: Tag, selector: str) -> Tag | None:
    for element in root.select(selector):
        if _inside_excluded(element, root, classes=(), ids=("chapters",)):
            continue
        if node_text(element):
            return element
    return None


def _first_h1(root: Tag) -> Tag | None:
    for element in root.find_all("h1"):
        if _inside_excluded(element, root, classes=(), ids=("chapters",)):
            continue
        if node_text(element):
            return element
    return None


def _work_id_from_messages(preface: Tag) -> str | None:
    ids: list[str] = []
    for message in preface.select(".message"):
        anchor_ids = _trusted_ids_from_anchors(message)
        ids.extend(anchor_ids)
        if not anchor_ids:
            for match in _TEXT_WORK_URL_RE.finditer(node_text(message)):
                ids.append(match.group(1))
    return _single_id(ids)


def parse_html(data: bytes) -> dict:
    """解析作品网页、下载前言或前言 XHTML，返回契约内的原始字段 dict。"""
    return parse_work(data)[1]


def parse_work(data: bytes) -> tuple[str, dict]:
    """在识别单篇结构时一并返回来源，避免从文件名推断格式。"""
    if not isinstance(data, (bytes, bytearray)):
        raise ValueError("HTML input must be bytes")
    try:
        text = bytes(data).decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise ValueError("HTML input must be UTF-8") from exc
    if not text.strip():
        raise ValueError("empty HTML document")
    try:
        soup = BeautifulSoup(text, "html.parser")
    except Exception as exc:  # html.parser 极少抛错，统一转为契约错误
        raise ValueError("unable to parse HTML") from exc

    # 调用者也可能直接传入整份 HTML。先剔除章节，防止未闭合的摘要跨界。
    for chapter in soup.select('#chapters, [id^="chapter-"], div.chapter, section.chapter, '
                               '#notes, #endnotes, .notes, .endnotes'):
        if chapter.parent is not None:
            chapter.decompose()

    web_meta = soup.select_one("dl.work.meta")
    web_preface = soup.select_one("#workskin .preface")
    if web_preface is None and web_meta is not None:
        web_preface = soup.select_one(".preface")
    download_preface = soup.find(id="preface")

    web_title_el = (
        _first_element(web_preface, ".title") if web_preface is not None else None
    )
    web_byline_el = (
        _first_element(web_preface, ".byline") if web_preface is not None else None
    )
    is_web = web_meta is not None or (
        web_preface is not None
        and (web_title_el is not None or web_byline_el is not None)
    )

    download_h1_el = (
        _first_h1(download_preface) if download_preface is not None else None
    )
    download_byline_el = (
        _first_element(download_preface, ".byline")
        if download_preface is not None
        else None
    )
    download_tags_dl = None
    download_stats_el = None
    download_work_id = None
    if download_preface is not None:
        download_tags_dl = download_preface.select_one(
            ".meta dl.tags"
        ) or download_preface.select_one("dl.tags")
        download_stats_el = _find_download_stats(download_preface)
        download_work_id = _work_id_from_messages(download_preface)
    is_download = download_preface is not None and any(
        (
            download_work_id is not None,
            download_tags_dl is not None,
            download_stats_el is not None,
            download_byline_el is not None,
        )
    )

    if not (is_web or is_download):
        raise ValueError("not an AO3 work page or download preface")

    result: dict = {}

    if is_web:
        if web_meta is not None:
            _extract_meta_tags(web_meta, result)
            stats_container = _find_web_stats(web_meta)
            if stats_container is not None:
                fields, state = _extract_stats_container(stats_container)
                _apply_stats(result, fields, state)
        if web_title_el is not None:
            title = node_text(web_title_el)
            if title:
                result["title"] = title
        # 仅对已确认的网页作品使用 head canonical / og:url，冲突则拒绝。
        work_ids = (
            _trusted_ids_from_anchors(web_title_el)
            if web_title_el is not None
            else []
        )
        work_ids.extend(_head_work_ids(soup))
        if len(set(work_ids)) > 1:
            raise ValueError("conflicting work identifiers")
        if work_ids:
            work_id = work_ids[0]
            result["work_id"] = work_id
            result["source_url"] = canonical(work_id)
        if web_byline_el is not None:
            authors = _authors_from_byline(web_byline_el)
            if authors:
                result["authors"] = authors
        _extract_collections_fallback(web_preface, result)
        summary = _extract_summary(web_preface)
        if summary:
            result["summary"] = summary

    if is_download:
        if "title" not in result and download_h1_el is not None:
            title = node_text(download_h1_el)
            if title:
                result["title"] = title
        if "authors" not in result and download_byline_el is not None:
            authors = _authors_from_byline(download_byline_el)
            if authors:
                result["authors"] = authors
        if "summary" not in result:
            summary = _extract_summary(download_preface)
            if summary:
                result["summary"] = summary
        if "work_id" not in result and download_work_id:
            result["work_id"] = download_work_id
            result["source_url"] = canonical(download_work_id)
        if download_tags_dl is not None:
            _extract_tag_pairs(download_tags_dl, result)
        _extract_collections_fallback(download_preface, result)
        if download_stats_el is not None:
            fields, state = _extract_stats_container(download_stats_el)
            _apply_stats(result, fields, state)

    # 只保留契约字段，去掉空值，避免夹带正文或注释。
    result = {key: value for key, value in result.items() if key in FIELDS}
    for key in list(result):
        value = result[key]
        if value is None or value == "" or value == []:
            del result[key]
    if not result:
        raise ValueError("no AO3 work metadata found")
    return ("detail" if is_web else "download"), result
