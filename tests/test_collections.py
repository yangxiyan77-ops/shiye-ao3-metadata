"""META120 合集字段与日期边界合成测试。"""

from __future__ import annotations

import json
import zipfile
from pathlib import Path

from ao3meta.cleaning import normalize
from ao3meta.epub_parser import parse_epub
from ao3meta.html_parser import parse_html
from ao3meta.listing import parse_listing
from ao3meta.schema import FIELDS

CONTAINER = b"""<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>"""
CONTAINER_PATH = "META-INF/container.xml"
OPF_PATH = "OEBPS/content.opf"


def _web_page(meta_html: str, *, extra: str = "", notes: str = "") -> bytes:
    return f"""<!DOCTYPE html><html><head><meta charset="utf-8">
    <title>Work</title><link rel="canonical" href="https://archiveofourown.org/works/555">
    </head><body>
    <header id="header"><nav><a href="/collections/nav-only">Nav Collection</a>
      <a href="/users/login">Log in</a></nav></header>
    <div id="main"><div id="workskin"><div class="preface group">
      <h2 class="title heading"><a href="/works/555">Collections Work</a></h2>
      <h3 class="byline heading"><a rel="author" href="/users/a">Writer</a></h3>
      <dl class="work meta group">
        <dt class="rating tags"><h3 class="heading">Rating:</h3></dt>
        <dd class="rating tags"><a class="tag">Teen And Up Audiences</a></dd>
        {meta_html}
        <dt class="stats"><h3 class="heading">Stats:</h3></dt>
        <dd class="stats"><dl class="stats">
          <dt class="published">Published:</dt><dd class="published">2024-01-02</dd>
          <dt class="status">Updated:</dt><dd class="status">2024-02-03</dd>
          <dt class="chapters">Chapters:</dt><dd class="chapters">2/2</dd>
        </dl></dd>
      </dl>
      {extra}
      <div class="summary module"><h3 class="heading">Summary:</h3>
        <blockquote class="userstuff"><p>Summary <a href="/collections/summary-only">Summary Coll</a>
          Published: 1999-01-01 Completed: 1999-02-02</p></blockquote></div>
      {notes}
    </div>
    <div id="chapters"><p>Body <a href="/collections/body-only">Body Coll</a>
      Published: 1999-04-04 Completed: 1999-05-05</p></div>
    </div></div></body></html>""".encode("utf-8")


def _download_page(meta_html: str, *, stats_text: str = (
    "Published: 2024-01-02 Updated: 2024-02-03 Words: 1,234 Chapters: 2/2"
)) -> bytes:
    return f"""<!DOCTYPE html><html><head><meta charset="utf-8"><title>Download</title></head>
    <body><div id="preface">
      <p class="message">Download of <a href="https://archiveofourown.org/works/98765">Work</a></p>
      <h1>Download Collections</h1>
      <h2 class="byline">by <a href="/users/a">Author</a></h2>
      <div class="meta"><dl class="tags">
        <dt>Fandom:</dt><dd><a href="/tags/1">Fandom A</a></dd>
        <dt>Series:</dt><dd><a href="/series/1">Series Alpha</a></dd>
        {meta_html}
        <dt>Stats:</dt><dd>{stats_text}</dd>
      </dl></div>
      <div class="summary"><h3>Summary:</h3>
        <blockquote><p>Summary <a href="/collections/summary-only">Summary Coll</a>
          Completed: 1999-02-02</p></blockquote></div>
      <div class="notes"><h3>Notes:</h3>
        <blockquote><p>Notes <a href="/collections/notes-only">Notes Coll</a></p></blockquote></div>
    </div>
    <div id="chapters"><p>Body <a href="/collections/body-only">Body Coll</a></p></div>
    </body></html>""".encode("utf-8")


def _listing_card(card_body: str, work_id: str = "12345") -> str:
    return f"""<li class="work blurb group" id="work_{work_id}">
      <div class="header module">
        <h4 class="heading"><a href="/works/{work_id}">Listing Work</a> by
          <a rel="author" href="/users/a">Author A</a></h4>
        <h5 class="fandoms heading"><a class="tag">Fandom A</a></h5>
        <p class="datetime">Completed: 5 February 2024</p>
      </div>
      {card_body}
    </li>"""


def _listing(*cards: str) -> bytes:
    return f"""<html><body><div id="main" class="works-index filtered region">
      <h2 class="heading">Works in <a href="/tags/1">Fandom A</a></h2>
      <form id="work-filters" action="/works"><input type="hidden" name="tag_id" value="1"></form>
      <ol class="work index group">{''.join(cards)}</ol></div></body></html>""".encode("utf-8")


def _assert_contract(result: dict) -> None:
    assert set(result) - {"_warnings"} <= set(FIELDS)
    assert len(FIELDS) == 27 and FIELDS[-2:] == ("extracted_at", "collections")


def test_web_detail_collections_multi_unicode_and_comma():
    page = _web_page("""
      <dt class="series"><h3 class="heading">Series:</h3></dt>
      <dd class="series"><span class="position">Part 1 of</span>
        <a href="/series/77">Series One</a></dd>
      <dt class="collections"><h3 class="heading">Collections:</h3></dt>
      <dd class="collections"><ul class="commas">
        <li><a href="/collections/alpha-one">Alpha, One</a></li>
        <li><a href="https://archiveofourown.org/collections/合集二">合集二</a></li>
        <li><a href="/collections/third">Third Café</a></li>
      </ul><span class="count">3 works</span>
      <a href="/series/78">Unrelated Series</a>
      <a href="/works/888">Unrelated Work</a>
      <a href="/users/friend">Unrelated User</a>
      <a href="/tags/1">Unrelated Tag</a></dd>
    """)
    result = parse_html(page)
    assert result["collections"] == ["Alpha, One", "合集二", "Third Café"]
    assert result["series"] == ["Series One"]
    assert result["published_date"] == "2024-01-02"
    assert result["updated_date"] == "2024-02-03"
    assert result["completed"] is True
    assert "completed_date" not in result
    assert "Notes Coll" not in json.dumps(result, ensure_ascii=False)
    assert "Body Coll" not in json.dumps(result, ensure_ascii=False)
    assert "Nav Collection" not in json.dumps(result, ensure_ascii=False)
    assert normalize(result)["collections"] == ["Alpha, One", "合集二", "Third Café"]
    _assert_contract(result)


def test_web_detail_collections_single_comma_and_plain_text():
    page = _web_page("""
      <dt class="collections"><h3 class="heading">Collections:</h3></dt>
      <dd class="collections">Single, With Comma</dd>
    """)
    result = parse_html(page)
    assert result["collections"] == ["Single, With Comma"]
    _assert_contract(result)

    direct = _web_page("""
      <dt>Collections:</dt><dd><a>No Href, One</a>
        <a href="/collections/two">Two</a></dd>
    """)
    assert parse_html(direct)["collections"] == ["No Href, One", "Two"]


def test_web_detail_collections_absent_or_only_counts_and_unrelated_links():
    plain = _web_page("")
    assert "collections" not in parse_html(plain)

    counts = _web_page("""
      <dt class="collections"><h3 class="heading">Collections:</h3></dt>
      <dd class="collections">3 works</dd>
    """)
    assert "collections" not in parse_html(counts)

    unrelated = _web_page("""
      <dt class="collections"><h3 class="heading">Collections:</h3></dt>
      <dd class="collections"><a href="/series/1">Series Link</a>
        <a href="/works/9">Work Link</a><a href="/users/u">User Link</a>
        <span>2</span></dd>
    """)
    assert "collections" not in parse_html(unrelated)


def test_web_detail_signed_out_header_and_explicit_completed_date():
    page = _web_page("""
      <dt class="collections"><h3 class="heading">Collections:</h3></dt>
      <dd class="collections"><a href="/collections/signed-in-visible">Visible, 合集</a></dd>
    """, extra="""
      <div id="signin"><form action="/users/login"><input type="password"></form></div>
    """).replace(
        b'<dt class="status">Updated:</dt><dd class="status">2024-02-03</dd>',
        b'<dt class="completed">Completed:</dt><dd class="completed">2024-03-04</dd>',
    )
    result = parse_html(page)
    assert result["collections"] == ["Visible, 合集"]
    assert result["completed_date"] == "2024-03-04"
    assert "updated_date" not in result
    _assert_contract(result)


def test_download_collections_multi_unicode_and_explicit_dates():
    page = _download_page("""
      <dt>Collections:</dt><dd><a href="/collections/one">Alpha, One</a>,
        <a href="https://archiveofourown.org/collections/合集二">合集二</a>
        <a href="/series/9">Unrelated Series</a>
        <a href="/works/9">Unrelated Work</a>
        <span>2 works</span></dd>
    """)
    result = parse_html(page)
    assert result["collections"] == ["Alpha, One", "合集二"]
    assert result["series"] == ["Series Alpha"]
    assert result["published_date"] == "2024-01-02"
    assert result["updated_date"] == "2024-02-03"
    assert result["completed"] is True
    assert "completed_date" not in result
    dumped = json.dumps(result, ensure_ascii=False)
    for secret in ("Notes Coll", "Body Coll"):
        assert secret not in dumped
    assert "Summary Coll" not in result["collections"]
    assert normalize(result)["collections"] == ["Alpha, One", "合集二"]
    _assert_contract(result)


def test_download_collections_single_and_absent_and_explicit_completed():
    single = _download_page("""
      <dt>Collection:</dt><dd>Single, With Comma</dd>
    """)
    assert parse_html(single)["collections"] == ["Single, With Comma"]

    absent = _download_page("")
    assert "collections" not in parse_html(absent)

    completed = _download_page(
        "<dt>Collections:</dt><dd><a href='/collections/one'>One</a></dd>",
        stats_text="Published: 2024-01-02 Completed: 2024-03-04 Chapters: 2/2",
    )
    result = parse_html(completed)
    assert result["completed_date"] == "2024-03-04"
    assert "updated_date" not in result
    assert result["collections"] == ["One"]
    _assert_contract(result)


def test_listing_collections_multi_and_single_cards():
    dedicated = _listing_card("""
      <ul class="collections">
        <li><a href="/collections/alpha-one">Alpha, One</a></li>
        <li><a href="/collections/合集二">合集二</a></li>
        <li><a href="/works/999">Unrelated Work</a></li>
        <li><span>4 works</span></li>
      </ul>
      <ul class="series"><li>Part 1 of <a href="/series/1">Series Alpha</a></li></ul>
      <blockquote class="userstuff summary"><p>Summary
        <a href="/collections/summary-only">Summary Coll</a></p></blockquote>
    """)
    tagged = _listing_card("""
      <ul class="tags commas">
        <li class="collections"><a class="tag" href="/collections/tag-one">Tag, Comma</a></li>
        <li class="freeforms"><a class="tag">Fluff</a></li>
      </ul>
    """, work_id="12346")
    plain = _listing_card("""
      <ul class="tags commas"><li class="freeforms"><a class="tag">Fluff</a></li></ul>
    """, work_id="12347")

    parsed = parse_listing(_listing(dedicated, tagged, plain))
    assert parsed is not None
    kind, cards = parsed
    assert kind == "fandom" and len(cards) == 3
    first = cards[0]
    assert first["collections"] == ["Alpha, One", "合集二"]
    assert first["series"] == ["Series Alpha"]
    assert first["updated_date"] == "2024-02-05"
    assert "published_date" not in first and "completed_date" not in first
    assert "Summary Coll" not in first["collections"]
    assert "Unrelated Work" not in json.dumps(first["collections"], ensure_ascii=False)
    assert cards[1]["collections"] == ["Tag, Comma"]
    assert "collections" not in cards[2]
    _assert_contract(first)
    assert normalize(first)["collections"] == ["Alpha, One", "合集二"]


def test_listing_collections_unrelated_links_and_counts_only_absent():
    card = _listing_card("""
      <ul class="collections">
        <li><a href="/series/1">Series Link</a></li>
        <li><a href="/works/2">Work Link</a></li>
        <li><span>5 works</span></li>
      </ul>
    """)
    parsed = parse_listing(_listing(card))
    assert parsed is not None
    kind, cards = parsed
    assert kind == "fandom" and len(cards) == 1
    assert "collections" not in cards[0]
    assert cards[0]["updated_date"] == "2024-02-05"
    assert "published_date" not in cards[0] and "completed_date" not in cards[0]


def _make_epub(directory: Path, files: dict[str, bytes]) -> Path:
    path = directory / "book.epub"
    with zipfile.ZipFile(path, "w") as zf:
        for name, data in files.items():
            zf.writestr(name, data)
    return path


def test_epub_preface_collections_and_explicit_dates(tmp_path):
    opf = b"""<?xml version="1.0" encoding="utf-8"?>
    <package xmlns="http://www.idpf.org/2007/opf"
             xmlns:opf="http://www.idpf.org/2007/opf" version="3.0">
      <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
        <dc:title>EPUB Work</dc:title>
        <dc:creator>EPUB Author</dc:creator>
        <dc:language>en</dc:language>
        <dc:identifier opf:scheme="AO3">555</dc:identifier>
        <dc:date opf:event="publication">2023-05-06</dc:date>
        <dc:date opf:event="modification">2025-02-01</dc:date>
      </metadata>
      <manifest><item id="preface" href="preface.xhtml" media-type="application/xhtml+xml"/></manifest>
      <spine><itemref idref="preface"/></spine>
    </package>"""
    preface = """<html><body><div id="preface">
      <h1>EPUB Collections</h1>
      <h2 class="byline">by EPUB Author</h2>
      <div class="meta"><dl class="tags">
        <dt>Fandom:</dt><dd>Fandom A</dd>
        <dt>Series:</dt><dd><a href="/series/1">Series Alpha</a></dd>
        <dt>Collections:</dt><dd><a href="/collections/one">Alpha, One</a>,
          <a href="/collections/二">合集二</a></dd>
      </dl></div>
      <div class="stats"><p>Published: 2023-05-06 Chapters: 2/2</p></div>
      <div class="summary"><h3>Summary:</h3><blockquote><p>EPUB Summary</p></blockquote></div>
      <div class="notes"><h3>Notes:</h3><blockquote><p>Notes
        <a href="/collections/notes-only">Notes Coll</a></p></blockquote></div>
      </div><div class="chapter">EPUB BODY</div></body></html>""".encode("utf-8")
    path = _make_epub(tmp_path, {
        CONTAINER_PATH: CONTAINER,
        OPF_PATH: opf,
        "OEBPS/preface.xhtml": preface,
    })
    result = parse_epub(path)
    assert result["collections"] == ["Alpha, One", "合集二"]
    assert result["series"] == ["Series Alpha"]
    assert result["published_date"] == "2023-05-06"
    assert result["completed"] is True
    assert "completed_date" not in result
    dumped = json.dumps(result, ensure_ascii=False)
    assert "Notes Coll" not in dumped and "EPUB BODY" not in dumped
    _assert_contract(result)


def test_epub_no_collections_absent(tmp_path):
    opf = b"""<?xml version="1.0" encoding="utf-8"?>
    <package xmlns="http://www.idpf.org/2007/opf"
             xmlns:opf="http://www.idpf.org/2007/opf" version="3.0">
      <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
        <dc:title>No Collections</dc:title>
        <dc:identifier opf:scheme="AO3">556</dc:identifier>
        <dc:date opf:event="modification">2025-02-01</dc:date>
      </metadata>
    </package>"""
    path = _make_epub(tmp_path, {
        CONTAINER_PATH: CONTAINER,
        OPF_PATH: opf,
    })
    result = parse_epub(path)
    assert "collections" not in result
    assert "published_date" not in result and "completed_date" not in result
    _assert_contract(result)
