"""离线解析 AO3 同人作品列表与搜索结果页中的作品卡片。"""

from __future__ import annotations

import re
from datetime import date
from urllib.parse import urlsplit

from bs4 import BeautifulSoup, Comment, NavigableString, Tag

from .html_common import collection_names, node_text, norm, summary_text, work_id_from_href
from .schema import FIELDS, canonical

__all__ = ["parse_listing"]

# 只信任结构内指向 AO3 作品本身的链接，不从摘要或任意文本猜测编号。
_USER_HREF_RE = re.compile(
    r"^(?:(?:https?:)?//(?:www\.)?archiveofourown\.org)?/users/[^/?#]+/?$",
    re.IGNORECASE,
)
_ISO_DATE_RE = re.compile(r"(?<![0-9])([0-9]{4}-[0-9]{2}-[0-9]{2})(?![0-9])")
_DMY_DATE_RE = re.compile(
    r"(?<![0-9])([0-9]{1,2})\s+([A-Za-z]{3,9})\.?,?\s+([0-9]{4})(?![0-9])"
)
_MDY_DATE_RE = re.compile(
    r"(?<![0-9])([A-Za-z]{3,9})\.?\s+([0-9]{1,2}),?\s+([0-9]{4})(?![0-9])"
)
_COUNT_RE = re.compile(r"[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+", re.ASCII)
_CHAPTERS_RE = re.compile(r"^(?:(\d+|\?)\s*/\s*(\d+|\?)|(\d+|\?))$")
_MORE_RE = re.compile(
    r"\b(?:show\s+more|more\s+tags|show\s+all\s+tags|see\s+all\s+tags|"
    r"expand\s+tags|view\s+all\s+tags)\b",
    re.IGNORECASE,
)
_MONTHS = {
    "jan": 1, "january": 1,
    "feb": 2, "february": 2,
    "mar": 3, "march": 3,
    "apr": 4, "april": 4,
    "may": 5,
    "jun": 6, "june": 6,
    "jul": 7, "july": 7,
    "aug": 8, "august": 8,
    "sep": 9, "sept": 9, "september": 9,
    "oct": 10, "october": 10,
    "nov": 11, "november": 11,
    "dec": 12, "december": 12,
}
_TAG_FIELDS = {
    "warnings": "archive_warnings",
    "warning": "archive_warnings",
    "relationships": "relationships",
    "relationship": "relationships",
    "characters": "characters",
    "character": "characters",
    "freeforms": "additional_tags",
    "freeform": "additional_tags",
    "additional_tags": "additional_tags",
    "additional-tags": "additional_tags",
    "fandoms": "fandoms",
    "fandom": "fandoms",
    "series": "series",
    "collections": "collections",
    "collection": "collections",
}
_FOLDED_CLASSES = {"hidden", "folded", "collapsed", "truncated", "fold"}
_RATING_CLASSES = {
    "rating-general-audience": "General Audiences",
    "rating-teen": "Teen And Up Audiences",
    "rating-mature": "Mature",
    "rating-explicit": "Explicit",
    "rating-notrated": "Not Rated",
}
_CATEGORY_CLASSES = {
    "category-gen": "Gen",
    "category-fem": "F/F",
    "category-het": "F/M",
    "category-slash": "M/M",
    "category-multi": "Multi",
    "category-other": "Other",
}
_WARNING_CODES = (
    "folded_tags",
    "truncated_tags",
    "completion_mismatch",
    "datetime_unparsed",
    "possible_summary_truncation",
)


def _classes(tag: Tag) -> set[str]:
    return {str(name).casefold() for name in (tag.get("class") or [])}


def _label_key(tag: Tag) -> str:
    return node_text(tag).rstrip("：:").strip().casefold()


def _inside_user_content(node: Tag, root: Tag) -> bool:
    """判断节点是否位于摘要等用户文本内，结构查询应跳过这些区域。"""
    current = node.parent
    while isinstance(current, Tag):
        if current.name == "blockquote" or (
            _classes(current) & {"summary", "notes", "endnotes", "userstuff"}
        ):
            return True
        if current is root:
            return False
        current = current.parent
    return False


def _all_structural(root: Tag, selector: str) -> list[Tag]:
    return [el for el in root.select(selector) if not _inside_user_content(el, root)]


def _first_structural(root: Tag, selector: str) -> Tag | None:
    for el in root.select(selector):
        if not _inside_user_content(el, root):
            return el
    return None


def _unique(values: list[str]) -> list[str]:
    result: list[str] = []
    for value in values:
        text = norm(value)
        if text and text not in result:
            result.append(text)
    return result


def _rel_tokens(tag: Tag) -> list[str]:
    rel = tag.get("rel") or []
    if isinstance(rel, str):
        rel = rel.split()
    return [str(token).casefold() for token in rel]


def _is_author_anchor(tag: Tag) -> bool:
    return "author" in _rel_tokens(tag)


def _url_path(href: object) -> str:
    if not isinstance(href, str) or not href.strip():
        return ""
    raw = href.strip()
    if raw.startswith(("http://", "https://", "//")):
        try:
            parsed = urlsplit("https:" + raw if raw.startswith("//") else raw)
        except ValueError:
            return ""
        if parsed.hostname not in {"archiveofourown.org", "www.archiveofourown.org"}:
            return ""
        return parsed.path
    return raw.split("?", 1)[0].split("#", 1)[0]


def _is_tags_href(href: object) -> bool:
    path = _url_path(href)
    parts = [part for part in path.split("/") if part]
    return len(parts) >= 2 and parts[0].casefold() == "tags"


def _listing_kind(soup: BeautifulSoup) -> str:
    for heading in soup.select("#main h2.heading, #main h2, h2.heading"):
        if any(_is_tags_href(a.get("href")) for a in heading.select("a[href]")):
            return "fandom"
        text = node_text(heading).casefold()
        if "works in" in text:
            return "fandom"
        if "search result" in text:
            return "search"
    for element in soup.select('link[rel~="canonical"], meta[property="og:url"]'):
        url = element.get("href") if element.name == "link" else element.get("content")
        path = _url_path(url)
        if "/works/search" in path.casefold():
            return "search"
        if _is_tags_href(url):
            return "fandom"
    form = soup.select_one("form#work-filters")
    if form is not None:
        action = form.get("action") or ""
        if "/works/search" in action.casefold():
            return "search"
        tag_input = form.select_one('input[name="tag_id"]')
        if tag_input is not None and str(tag_input.get("value") or "").strip():
            return "fandom"
    return "fandom" if soup.select_one("#main.works-index") else "search"


def _find_cards(soup: BeautifulSoup) -> tuple[bool, list[Tag]]:
    # 单篇的摘要和 Notes 也能包含 HTML 列表，不能用它们识别作品。
    if _first_structural(soup, "#preface, dl.work.meta, #workskin .preface"):
        return False, []
    index = _first_structural(soup, "ol.work.index")
    if index is not None:
        cards = [li for li in index.find_all("li", recursive=False)
                 if _classes(li) & {"work", "blurb"}]
        return True, cards
    cards = _all_structural(soup, "li.work.blurb")
    return bool(cards), cards


def _extract_heading(heading: Tag | None) -> tuple[str | None, list[str]]:
    if heading is None:
        return None, []
    anchors = heading.find_all("a")
    author_anchors = [anchor for anchor in anchors if _is_author_anchor(anchor)]
    title = None
    for anchor in anchors:
        if _is_author_anchor(anchor):
            continue
        text = node_text(anchor)
        if text:
            title = text
            break
    if title is None and not author_anchors:
        text = node_text(heading)
        if text:
            match = re.match(r"^(.*?)(?:\s+by\s+.*)?$", text, flags=re.IGNORECASE)
            title = (match.group(1).strip() if match else text) or None

    authors = [text for anchor in author_anchors if (text := node_text(anchor))]
    if authors:
        return title, _unique(authors)

    # 非标准署名：按顺序取用户链接，遇到 "for" 后的赠送对象即停止。
    authors = []
    seen_for = False
    for child in heading.children:
        if isinstance(child, Tag):
            if child.name != "a":
                continue
            href = child.get("href") or ""
            if not seen_for and isinstance(href, str) and _USER_HREF_RE.fullmatch(href.strip()):
                text = node_text(child)
                if text and text not in authors:
                    authors.append(text)
        elif isinstance(child, NavigableString) and not isinstance(child, Comment):
            if re.search(r"\bfor\b", str(child), re.IGNORECASE):
                seen_for = True
    if authors:
        return title, authors

    text = node_text(heading)
    if title and text.startswith(title):
        text = text[len(title):].strip()
    text = re.sub(r"^(?:by|written\s+by)\s+", "", text, flags=re.IGNORECASE)
    text = re.split(r"\s+for\s+", text, maxsplit=1, flags=re.IGNORECASE)[0].strip()
    if not text:
        return title, []
    parts = [
        part.strip()
        for part in re.split(r"\s*(?:,|&|\band\b)\s*", text, flags=re.IGNORECASE)
        if part.strip()
    ]
    return title, _unique(parts)


def _extract_fandoms(card: Tag) -> list[str]:
    values: list[str] = []
    for heading in _all_structural(card, "h5.fandoms, h5.fandom"):
        anchors = heading.select("a.tag") or heading.find_all("a")
        values.extend(node_text(anchor) for anchor in anchors)
    return _unique(values)


def _is_folded_marker(tag: Tag) -> bool:
    if tag.has_attr("hidden"):
        return True
    if str(tag.get("aria-hidden") or "").strip().casefold() == "true":
        return True
    if _classes(tag) & _FOLDED_CLASSES:
        return True
    if tag.name == "details" and not tag.has_attr("open"):
        return True
    style = str(tag.get("style") or "").replace(" ", "").casefold()
    return "display:none" in style or "visibility:hidden" in style


def _is_fold_control(tag: Tag) -> bool:
    classes = _classes(tag)
    if any(
        token in name
        for name in classes
        for token in ("more", "toggle", "expand", "collapse", "fold")
    ):
        return True
    if tag.name in ("button", "summary") and _MORE_RE.search(node_text(tag)):
        return True
    return False


def _folded_tags_present(card: Tag, tag_lists: list[Tag]) -> bool:
    for tag_list in tag_lists:
        if _is_folded_marker(tag_list):
            return True
        for name in tag_list.attrs:
            key = str(name).casefold()
            if "fold" in key or "truncat" in key:
                return True
        for element in tag_list.find_all(True):
            if _is_folded_marker(element) or _is_fold_control(element):
                return True
            if element.name in ("button", "span", "summary") and _MORE_RE.search(
                node_text(element)
            ):
                return True
    for element in _all_structural(
        card, "details, [hidden], .hidden, .folded, .collapsed, [class]"
    ):
        if element.name == "details" and element.has_attr("open"):
            continue
        classes = _classes(element)
        if not (_is_folded_marker(element) or _is_fold_control(element)):
            continue
        if element.name == "a" and "tag" in classes:
            continue
        if (
            element.name in ("details", "button", "summary")
            or element.find("a.tag") is not None
            or "tag" in " ".join(classes)
            or _is_fold_control(element)
        ):
            return True
    for element in _all_structural(card, "a, button, summary, span"):
        if element.name == "a" and "tag" in _classes(element):
            continue
        if element.find_parent(["h4", "h5"]) is not None:
            continue
        if _MORE_RE.search(node_text(element)):
            return True
    return False


def _parse_tags(card: Tag) -> tuple[dict[str, list[str]], bool, bool]:
    values: dict[str, list[str]] = {}
    tag_lists = _all_structural(card, "ul.tags")
    folded = _folded_tags_present(card, tag_lists)
    truncated = False
    for tag_list in tag_lists:
        items = tag_list.find_all("li", recursive=False) or tag_list.find_all("li")
        for item in items:
            classes = _classes(item)
            field = next(
                (_TAG_FIELDS[name] for name in classes if name in _TAG_FIELDS), None
            )
            if field == "collections":
                item_values = collection_names(item)
            else:
                anchors = item.select("a.tag") or item.find_all("a")
                item_values = [node_text(anchor) for anchor in anchors]
                item_values = [text for text in item_values if text]
                if not item_values:
                    text = node_text(item)
                    if text:
                        item_values = [text]
            if _is_folded_marker(item):
                folded = True
            for element in item.find_all(True):
                if _is_folded_marker(element):
                    folded = True
            for text in item_values:
                if text.endswith(("...", "…")):
                    truncated = True
                if field is not None and text not in values.setdefault(field, []):
                    values[field].append(text)
    return values, folded, truncated


def _extract_series(card: Tag) -> list[str]:
    values: list[str] = []
    for series_list in _all_structural(card, "ul.series"):
        anchors = series_list.find_all("a")
        if anchors:
            values.extend(node_text(anchor) for anchor in anchors)
        else:
            values.extend(node_text(item) for item in series_list.find_all("li"))
    return _unique(values)


def _extract_collections(card: Tag) -> list[str]:
    values: list[str] = []
    for node in _all_structural(
        card,
        "ul.collections, ul.collection, ol.collections, ol.collection, "
        "div.collections, div.collection, section.collections, section.collection, "
        "h5.collections, h5.collection, dd.collections, dd.collection",
    ):
        if node.name == "blockquote" or (
            _classes(node) & {"summary", "notes", "endnotes", "userstuff"}
        ):
            continue
        values.extend(collection_names(node))
    return _unique(values)


def _extract_rating(card: Tag) -> str | None:
    for span in _all_structural(card, "ul.required-tags span.rating"):
        inner = span.select_one("span.text") or span
        text = node_text(inner) or norm(str(span.get("title") or ""))
        if text:
            return text
        for name in _classes(span):
            if name in _RATING_CLASSES:
                return _RATING_CLASSES[name]
    return None


def _extract_categories(card: Tag) -> list[str]:
    values: list[str] = []
    for span in _all_structural(
        card, "ul.required-tags span.category, ul.required-tags span.categories"
    ):
        inner = span.select_one("span.text") or span
        text = node_text(inner) or norm(str(span.get("title") or ""))
        if text:
            parts = [part.strip() for part in text.split(",") if part.strip()]
        else:
            parts = [
                _CATEGORY_CLASSES[name]
                for name in _classes(span)
                if name in _CATEGORY_CLASSES
            ]
        for part in parts:
            if part and part not in values:
                values.append(part)
    return values


def _extract_warning_fallback(card: Tag) -> list[str]:
    for span in _all_structural(card, "ul.required-tags span.warnings"):
        inner = span.select_one("span.text") or span
        text = node_text(inner) or norm(str(span.get("title") or ""))
        if text:
            return _unique([part.strip() for part in text.split(",") if part.strip()])
        classes = _classes(span)
        if "warning-no" in classes:
            return ["No Archive Warnings Apply"]
        if "warning-choosenotto" in classes:
            return ["Creator Chose Not To Use Archive Warnings"]
    return []


def _single_text(node: Tag) -> str:
    for anchor in node.find_all("a"):
        text = node_text(anchor)
        if text:
            return text
    return node_text(node)


def _strict_int(text: str) -> int | None:
    if not _COUNT_RE.fullmatch(text):
        return None
    return int(text.replace(",", ""))


def _parse_chapters_token(value: str) -> tuple[int | None, int | None, str]:
    match = _CHAPTERS_RE.fullmatch(value)
    if not match:
        return None, None, "none"
    if match.group(3) is not None:
        token = match.group(3)
        return (int(token) if token.isdigit() else None), None, "none"
    current_text, total_text = match.group(1), match.group(2)
    current = int(current_text) if current_text.isdigit() else None
    if total_text.isdigit():
        total = int(total_text)
        if current is None:
            return None, total, "none"
        return current, total, "complete" if current == total else "incomplete"
    return current, None, "unknown_total"


def _extract_updated_date(card: Tag, flags: dict[str, bool]) -> str | None:
    element = _first_structural(card, "p.datetime")
    if element is None:
        return None
    text = node_text(element)
    if not text:
        flags["datetime_unparsed"] = True
        return None
    match = _ISO_DATE_RE.search(text)
    if match:
        try:
            return date.fromisoformat(match.group(1)).isoformat()
        except ValueError:
            pass
    match = _DMY_DATE_RE.search(text)
    if match:
        month = _MONTHS.get(match.group(2).casefold())
        if month is not None:
            try:
                return date(int(match.group(3)), month, int(match.group(1))).isoformat()
            except ValueError:
                pass
    match = _MDY_DATE_RE.search(text)
    if match:
        month = _MONTHS.get(match.group(1).casefold())
        if month is not None:
            try:
                return date(int(match.group(3)), month, int(match.group(2))).isoformat()
            except ValueError:
                pass
    flags["datetime_unparsed"] = True
    return None


def _extract_stats(card: Tag, flags: dict[str, bool]) -> dict:
    values: dict = {}
    stats = _first_structural(card, "dl.stats")
    chapter_state = "none"
    if stats is not None:
        # 缺失 dd 时不能跨过下一个 dt。优先采用 dd 自身的字段名。
        fields = {"language", "words", "chapters", "comments", "kudos",
                  "bookmarks", "hits", "published", "updated", "completed"}
        for dd in stats.find_all("dd", recursive=False):
            labels = _classes(dd) & fields
            dt = dd.find_previous_sibling()
            if len(labels) == 1:
                key = labels.pop()
            elif dt is not None and dt.name == "dt":
                key = _label_key(dt)
            else:
                continue
            if key not in fields:
                continue
            if key in {"published", "updated", "completed"}:
                match = _ISO_DATE_RE.search(node_text(dd))
                if match:
                    values[key + "_date"] = match.group(1)
                continue
            if key == "language":
                text = _single_text(dd)
                if text:
                    values["language"] = text
            elif key == "chapters":
                current, total, state = _parse_chapters_token(node_text(dd))
                if current is not None:
                    values["chapters_current"] = current
                if total is not None:
                    values["chapters_total"] = total
                if state != "none":
                    chapter_state = state
            else:
                number = _strict_int(node_text(dd))
                if number is not None:
                    values[key] = number

    indicator: bool | None = None
    span = _first_structural(card, "ul.required-tags span.iswip")
    if span is not None:
        classes = _classes(span)
        if "complete-yes" in classes:
            indicator = True
        elif "complete-no" in classes:
            indicator = False
    if chapter_state == "complete":
        values["completed"] = True
        if indicator is False:
            flags["completion_mismatch"] = True
    elif chapter_state == "incomplete":
        values["completed"] = False
        if indicator is True:
            flags["completion_mismatch"] = True
    elif chapter_state == "unknown_total":
        values["completed"] = False
        if indicator is True:
            flags["completion_mismatch"] = True
    elif indicator is not None:
        values["completed"] = indicator
    return values


def _extract_summary(card: Tag) -> str | None:
    for node in _all_structural(card, "blockquote.summary, div.summary"):
        block = node if node.name == "blockquote" else node.find("blockquote")
        if block is not None and (text := summary_text(block)):
            return text
    return None


def _parse_card(card: Tag) -> dict | None:
    try:
        return _build_card(card)
    except Exception:
        return None


def _build_card(card: Tag) -> dict | None:
    flags = {code: False for code in _WARNING_CODES}
    heading = _first_structural(card, "h4.heading")
    title, authors = _extract_heading(heading)

    trusted_ids: list[str] = []
    if heading is not None:
        for anchor in heading.find_all("a"):
            work_id = work_id_from_href(anchor.get("href"))
            if work_id:
                trusted_ids.append(work_id)
    stats_node = _first_structural(card, "dl.stats")
    if stats_node is not None:
        for anchor in stats_node.find_all("a"):
            work_id = work_id_from_href(anchor.get("href"))
            if work_id:
                trusted_ids.append(work_id)
    if len(set(trusted_ids)) > 1:
        return None
    work_id = trusted_ids[0] if trusted_ids else None

    container = re.fullmatch(r"work_([1-9][0-9]*)", str(card.get("id", "")))
    if container and work_id and container[1] != work_id:
        return None
    tag_values, folded, truncated = _parse_tags(card)
    flags["folded_tags"] = folded
    fandoms = _unique(_extract_fandoms(card) + tag_values.get("fandoms", []))
    series = _unique(_extract_series(card) + tag_values.get("series", []))
    collections = _unique(_extract_collections(card) + tag_values.get("collections", []))
    warnings = _unique(
        tag_values.get("archive_warnings", []) + _extract_warning_fallback(card)
    )
    categories = _extract_categories(card)
    rating = _extract_rating(card)
    summary = _extract_summary(card)
    if summary and (summary.endswith(("...", "…")) or
                    card.select_one(".summary.truncated, .summary .read-more")):
        flags["possible_summary_truncation"] = True
    updated_date = _extract_updated_date(card, flags)
    stats = _extract_stats(card, flags)

    for field_values in (
        fandoms,
        series,
        collections,
        warnings,
        categories,
        tag_values.get("relationships", []),
        tag_values.get("characters", []),
        tag_values.get("additional_tags", []),
    ):
        if any(value.endswith(("...", "…")) for value in field_values):
            truncated = True
    flags["truncated_tags"] = truncated

    raw = {
        "work_id": work_id, "source_url": canonical(work_id) if work_id else None,
        "title": title, "authors": authors, "fandoms": fandoms, "rating": rating,
        "archive_warnings": warnings, "categories": categories, "series": series,
        "collections": collections, "summary": summary, "updated_date": updated_date,
        **stats,
    }
    for field in ("characters", "relationships", "additional_tags"):
        raw[field] = tag_values.get(field)
    if not raw.get("work_id") and not raw.get("title"):
        return None
    ordered = {
        key: raw[key]
        for key in FIELDS
        if key != "extracted_at" and raw.get(key) not in (None, "", [])
    }
    ordered["_warnings"] = [code for code in _WARNING_CODES if flags[code]]
    return ordered


def parse_listing(data: bytes) -> tuple[str, list[dict | None]] | None:
    """解析同人作品列表或搜索结果页，返回 (kind, 卡片原始字典列表)。"""
    if not isinstance(data, (bytes, bytearray)):
        raise ValueError("HTML input must be bytes")
    try:
        text = bytes(data).decode("utf-8-sig")
    except UnicodeDecodeError:
        return None
    if not text.strip():
        return None
    try:
        soup = BeautifulSoup(text, "html.parser")
    except Exception:
        return None
    is_listing, cards = _find_cards(soup)
    if not is_listing:
        return None
    return _listing_kind(soup), [_parse_card(card) for card in cards]
