"""单篇和列表共用的作品链接校验与摘要文本处理。"""

import re

from bs4 import Comment, NavigableString, Tag

_WORK_HREF_RE = re.compile(
    r"^(?:(?:https?:)?//(?:www\.)?archiveofourown\.org)?"
    r"/works/([1-9][0-9]*)(?:/chapters/[0-9]+)?/?(?:[?#].*)?$",
    re.IGNORECASE,
)
_COLLECTION_HREF_RE = re.compile(
    r"^(?:(?:https?:)?//(?:www\.)?archiveofourown\.org)?"
    r"/collections/[^/?#]+(?:/works)?/?(?:[?#].*)?$",
    re.IGNORECASE,
)
_COLLECTION_COUNT_RE = re.compile(
    r"\(?[0-9][0-9,]*\)?(?:\s*(?:works?|collections?|items?|篇|个|条))?", re.IGNORECASE
)
_COLLECTION_LABEL_RE = re.compile(r"^collections?\s*:?$", re.IGNORECASE)


def norm(text: str) -> str:
    """折叠空白，保留 Unicode 字符本身。"""
    return " ".join(text.replace("\xa0", " ").split())


def node_text(node: Tag | None) -> str:
    if node is None:
        return ""
    return norm(node.get_text(" ", strip=True))


def work_id_from_href(href: object) -> str | None:
    if not isinstance(href, str):
        return None
    match = _WORK_HREF_RE.fullmatch(href.strip())
    return match.group(1) if match else None


def _collection_excluded(node: Tag) -> bool:
    for parent in (node, *node.parents):
        if (parent.name == "blockquote" or parent.has_attr("hidden")
                or parent.get("aria-hidden") == "true"
                or {"summary", "notes", "endnotes", "userstuff", "hidden"} & set(parent.get("class", []))
                or re.search(r"(display\s*:\s*none|visibility\s*:\s*hidden)", parent.get("style", ""), re.I)):
            return True
    return False


def _collection_anchor_name(anchor: Tag) -> str:
    """只接受合集链接或无 href 的展示锚点，忽略统计与其他链接。"""
    text = node_text(anchor)
    if not text or _collection_excluded(anchor):
        return ""
    href = anchor.get("href")
    if isinstance(href, str) and href.strip():
        if not _COLLECTION_HREF_RE.fullmatch(href.strip()):
            return ""
    return text


def collection_names(node: Tag | None) -> list[str]:
    """提取合集名，保留源顺序、Unicode 与名称内逗号，不拆分、不猜数字。"""
    if node is None or _collection_excluded(node):
        return []
    values: list[str] = []

    def add(raw: str, *, linked: bool = False) -> None:
        text = norm(raw)
        if not linked:
            text = re.sub(r"^collections?\s*:\s*", "", text, flags=re.IGNORECASE)
        if not text or _COLLECTION_LABEL_RE.fullmatch(text) or _COLLECTION_COUNT_RE.fullmatch(text):
            return
        if text not in values:
            values.append(text)

    items = node.find_all("li")
    if items:
        for item in items:
            if _collection_excluded(item):
                continue
            anchors = item.find_all("a")
            if anchors:
                for anchor in anchors:
                    add(_collection_anchor_name(anchor), linked=True)
            else:
                add(node_text(item))
        return values
    anchors = node.find_all("a")
    if anchors:
        for anchor in anchors:
            add(_collection_anchor_name(anchor), linked=True)
        return values
    add(node_text(node))
    return values


def _collect_block_lines(node: Tag, lines: list[str]) -> None:
    pending: list[str] = []

    def flush() -> None:
        text = norm("".join(pending))
        if text:
            lines.append(text)
        pending.clear()

    for child in node.children:
        if isinstance(child, Comment):
            continue
        if isinstance(child, Tag):
            if child.name in ("script", "style", "template", "noscript"):
                continue
            if child.name in ("p", "li", "div", "section", "blockquote"):
                flush()
                _collect_block_lines(child, lines)
                flush()
            elif child.name == "br":
                flush()
            else:
                pending.append(child.get_text(""))
        elif isinstance(child, NavigableString):
            pending.append(str(child))
    flush()


def summary_text(block: Tag) -> str | None:
    lines: list[str] = []
    _collect_block_lines(block, lines)
    return "\n".join(lines) or None
