import json

import pytest

from ao3meta.html_parser import parse_html
from ao3meta.schema import FIELDS

WEB_PAGE = """<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>Site Shell</title></head>
<body>
  <div id="main" class="works-show region">
    <div id="workskin">
      <div class="preface group">
        <h2 class="title heading">
          <a href="/works/12345">星海之约 &amp; Beyond</a>
        </h2>
        <h3 class="byline heading">
          <a rel="author" href="/users/alice">Alice 爱丽丝</a>
          <a rel="author" href="/users/bob">Bob O'Brien</a>
        </h3>
        <dl class="work meta group">
          <dt class="rating tags"><h3 class="heading">Rating:</h3></dt>
          <dd class="rating tags"><a class="tag" rel="tag" href="/tags/1">Teen And Up Audiences</a></dd>
          <dt class="warning tags"><h3 class="heading">Archive Warning:</h3></dt>
          <dd class="warning tags"><a class="tag" href="/tags/2">Major Character Death</a></dd>
          <dt class="category tags"><h3 class="heading">Category:</h3></dt>
          <dd class="category tags"><a class="tag" href="/tags/3">F/M</a><a class="tag" href="/tags/4">Gen</a></dd>
          <dt class="fandom tags"><h3 class="heading">Fandom:</h3></dt>
          <dd class="fandom tags"><a class="tag" href="/tags/5">Original Work</a><a class="tag" href="/tags/6">Café 宇宙</a></dd>
          <dt class="relationship tags"><h3 class="heading">Relationship:</h3></dt>
          <dd class="relationship tags"><a class="tag" href="/tags/7">Alice/Bob</a></dd>
          <dt class="character tags"><h3 class="heading">Character:</h3></dt>
          <dd class="character tags"><a class="tag" href="/tags/8">Alice</a></dd>
          <dt class="freeform tags"><h3 class="heading">Additional Tags:</h3></dt>
          <dd class="freeform tags"><a class="tag" href="/tags/9">Fluff</a><a class="tag" href="/tags/10">中文标签</a></dd>
          <dt class="language"><h3 class="heading">Language:</h3></dt>
          <dd class="language">English</dd>
          <dt class="series"><h3 class="heading">Series:</h3></dt>
          <dd class="series"><span class="position">Part 1 of</span> <a href="/series/77">First Series</a>, <a href="/series/78">第二系列</a></dd>
          <dt class="stats"><h3 class="heading">Stats:</h3></dt>
          <dd class="stats">
            <dl class="stats">
              <dt class="published">Published:</dt><dd class="published">2024-01-02</dd>
              <dt class="status">Updated:</dt><dd class="status">2024-02-03</dd>
              <dt class="words">Words:</dt><dd class="words">1,234</dd>
              <dt class="chapters">Chapters:</dt><dd class="chapters">2/?</dd>
              <dt class="comments">Comments:</dt><dd class="comments">12</dd>
              <dt class="kudos">Kudos:</dt><dd class="kudos">345</dd>
              <dt class="bookmarks">Bookmarks:</dt><dd class="bookmarks">6</dd>
              <dt class="hits">Hits:</dt><dd class="hits">7,890</dd>
            </dl>
          </dd>
        </dl>
        <div class="summary module">
          <h3 class="heading">Summary:</h3>
          <blockquote class="userstuff"><p>第一段 summary.</p><p>Second paragraph — 你好。</p></blockquote>
        </div>
        <div class="notes module">
          <h3 class="heading">Notes:</h3>
          <blockquote class="userstuff"><p>要忽略的 Notes: Published: 1999-01-01 Words: 99,999.</p></blockquote>
        </div>
      </div>
      <div id="chapters" class="userstuff module">
        <h1>Chapter 1</h1>
        <p>Chapter body mentions Summary: fake and Published: 2000-01-01.</p>
        <blockquote><p>Fake summary from chapter.</p></blockquote>
      </div>
    </div>
  </div>
</body>
</html>
"""

DOWNLOAD_PAGE = """<!DOCTYPE html>
<html lang="en">
<head><meta charset="utf-8"><title>Download</title></head>
<body>
<div id="preface">
  <p class="message">This is a download of <a href="https://archiveofourown.org/works/98765">Downloaded Work</a> by its authors.</p>
  <h1>下载作品 — 标题</h1>
  <h2 class="byline">by <a href="/users/a">作者甲</a> and <a href="/users/b">Author B</a></h2>
  <div class="meta">
    <dl class="tags">
      <dt>Rating:</dt><dd><a href="/tags/1">General Audiences</a></dd>
      <dt>Archive Warning:</dt><dd><a href="/tags/2">No Archive Warnings Apply</a></dd>
      <dt>Fandom:</dt><dd><a href="/tags/3">Fandom One</a>, <a href="/tags/4">Fandom Two</a></dd>
      <dt>Relationships:</dt><dd><a href="/tags/5">A &amp; B</a></dd>
      <dt>Character:</dt><dd>Char One, Char Two</dd>
      <dt>Additional Tags:</dt><dd><a href="/tags/6">Tag One</a>, <a href="/tags/7">Tag Two</a></dd>
      <dt>Categories:</dt><dd><a href="/tags/8">F/F</a></dd>
      <dt>Language:</dt><dd>English</dd>
      <dt>Series:</dt><dd><a href="/series/9">Series Alpha</a>, <a href="/series/10">Series Beta</a></dd>
    </dl>
  </div>
  <div class="stats">
    <h3 class="heading">Stats:</h3>
    <p>Published: 2023-05-06 Updated: 2023-06-07 Words: 1,234 Chapters: 2/?</p>
  </div>
  <div class="summary">
    <h3 class="heading">Summary:</h3>
    <blockquote class="userstuff"><p>Summary 正文，避免 Notes。</p></blockquote>
  </div>
  <div class="notes">
    <h3 class="heading">Notes:</h3>
    <blockquote class="userstuff"><p>Notes 不要读取。</p></blockquote>
  </div>
</div>
<div id="chapters"><p>Chapter text with fake Summary: and Published: 1999-01-01.</p></div>
</body>
</html>
"""


def assert_contract_shape(result: dict) -> None:
    assert set(result) <= set(FIELDS)
    assert "body" not in result and "notes" not in result


def test_web_work_page_extracts_metadata():
    result = parse_html(WEB_PAGE.encode("utf-8"))
    assert result["work_id"] == "12345"
    assert result["source_url"] == "https://archiveofourown.org/works/12345"
    assert result["title"] == "星海之约 & Beyond"
    assert result["authors"] == ["Alice 爱丽丝", "Bob O'Brien"]
    assert result["rating"] == "Teen And Up Audiences"
    assert result["archive_warnings"] == ["Major Character Death"]
    assert result["categories"] == ["F/M", "Gen"]
    assert result["fandoms"] == ["Original Work", "Café 宇宙"]
    assert result["relationships"] == ["Alice/Bob"]
    assert result["characters"] == ["Alice"]
    assert result["additional_tags"] == ["Fluff", "中文标签"]
    assert result["language"] == "English"
    assert result["series"] == ["First Series", "第二系列"]
    assert result["published_date"] == "2024-01-02"
    assert result["updated_date"] == "2024-02-03"
    assert "completed_date" not in result
    assert result["words"] == 1234
    assert result["chapters_current"] == 2
    assert "chapters_total" not in result
    assert result["completed"] is False
    assert result["comments"] == 12
    assert result["kudos"] == 345
    assert result["bookmarks"] == 6
    assert result["hits"] == 7890
    assert result["summary"] == "第一段 summary.\nSecond paragraph — 你好。"
    assert_contract_shape(result)
    dumped = json.dumps(result, ensure_ascii=False)
    assert "要忽略的 Notes" not in dumped
    assert "Chapter body" not in dumped
    assert "Fake summary" not in dumped


def test_download_preface_extracts_metadata():
    result = parse_html(DOWNLOAD_PAGE.encode("utf-8"))
    assert result["work_id"] == "98765"
    assert result["source_url"] == "https://archiveofourown.org/works/98765"
    assert result["title"] == "下载作品 — 标题"
    assert result["authors"] == ["作者甲", "Author B"]
    assert result["rating"] == "General Audiences"
    assert result["archive_warnings"] == ["No Archive Warnings Apply"]
    assert result["fandoms"] == ["Fandom One", "Fandom Two"]
    assert result["relationships"] == ["A & B"]
    assert result["characters"] == ["Char One", "Char Two"]
    assert result["additional_tags"] == ["Tag One", "Tag Two"]
    assert result["categories"] == ["F/F"]
    assert result["language"] == "English"
    assert result["series"] == ["Series Alpha", "Series Beta"]
    assert result["published_date"] == "2023-05-06"
    assert result["updated_date"] == "2023-06-07"
    assert result["words"] == 1234
    assert result["chapters_current"] == 2
    assert "chapters_total" not in result
    assert result["completed"] is False
    assert result["summary"] == "Summary 正文，避免 Notes。"
    assert_contract_shape(result)
    dumped = json.dumps(result, ensure_ascii=False)
    assert "Notes 不要读取" not in dumped
    assert "Chapter text" not in dumped


@pytest.mark.parametrize(
    "labels",
    [
        {
            "rating": "Rating:",
            "warning": "Archive Warning:",
            "fandom": "Fandom:",
            "relationship": "Relationship:",
            "character": "Character:",
            "tags": "Additional Tag:",
            "category": "Category:",
            "language": "Language:",
            "series": "Series",
        },
        {
            "rating": "Ratings:",
            "warning": "Archive Warnings:",
            "fandom": "Fandoms:",
            "relationship": "Relationships:",
            "character": "Characters:",
            "tags": "Additional Tags:",
            "category": "Categories:",
            "language": "Languages:",
            "series": "Series:",
        },
    ],
)
def test_download_singular_and_plural_labels(labels):
    html = f"""<html><body><div id="preface">
      <h1>Labels</h1>
      <div class="meta"><dl class="tags">
        <dt>{labels["rating"]}</dt><dd>Teen And Up Audiences</dd>
        <dt>{labels["warning"]}</dt><dd><a>Graphic Depictions Of Violence</a></dd>
        <dt>{labels["fandom"]}</dt><dd><a>Fandom A</a>, <a>Fandom B</a></dd>
        <dt>{labels["relationship"]}</dt><dd><a>Rel A</a>, <a>Rel B</a></dd>
        <dt>{labels["character"]}</dt><dd><a>Char A</a></dd>
        <dt>{labels["tags"]}</dt><dd><a>Tag A</a>, <a>Tag B</a></dd>
        <dt>{labels["category"]}</dt><dd><a>M/M</a></dd>
        <dt>{labels["language"]}</dt><dd>English</dd>
        <dt>{labels["series"]}</dt><dd><a>Series A</a></dd>
      </dl></div>
    </div></body></html>"""
    result = parse_html(html.encode("utf-8"))
    assert result["rating"] == "Teen And Up Audiences"
    assert result["archive_warnings"] == ["Graphic Depictions Of Violence"]
    assert result["fandoms"] == ["Fandom A", "Fandom B"]
    assert result["relationships"] == ["Rel A", "Rel B"]
    assert result["characters"] == ["Char A"]
    assert result["additional_tags"] == ["Tag A", "Tag B"]
    assert result["categories"] == ["M/M"]
    assert result["language"] == "English"
    assert result["series"] == ["Series A"]
    assert "completed" not in result


def test_download_completed_stats_variants():
    html = """<html><body><div id="preface">
      <h1>Finished Work</h1>
      <p class="message">Download: https://archiveofourown.org/works/222</p>
      <div class="stats"><p>Published: 2022-01-01 Completed: 2022-02-02 Words: 0 Chapters: 1/1</p></div>
    </div></body></html>"""
    result = parse_html(html.encode("utf-8"))
    assert result["work_id"] == "222"
    assert result["published_date"] == "2022-01-01"
    assert result["completed_date"] == "2022-02-02"
    assert "updated_date" not in result
    assert result["words"] == 0
    assert result["chapters_current"] == 1
    assert result["chapters_total"] == 1
    assert result["completed"] is True
    assert "summary" not in result

    incomplete = html.replace("Chapters: 1/1", "Chapters: 3/5")
    result = parse_html(incomplete.encode("utf-8"))
    assert result["chapters_current"] == 3
    assert result["chapters_total"] == 5
    assert result["completed"] is False

    completed_only = """<html><body><div id="preface">
      <h1>Date Only</h1>
      <div class="stats"><p>Published: 2022-01-01 Completed: 2022-02-02 Words: 10</p></div>
    </div></body></html>"""
    result = parse_html(completed_only.encode("utf-8"))
    assert result["completed"] is True
    assert "chapters_current" not in result

    missing_state = """<html><body><div id="preface">
      <h1>Unknown</h1>
      <div class="stats"><p>Published: 2022-01-01 Words: 10</p></div>
    </div></body></html>"""
    result = parse_html(missing_state.encode("utf-8"))
    assert "completed" not in result
    assert "chapters_current" not in result


def test_download_stats_counts_text():
    html = """<html><body><div id="preface">
      <h1>Counts</h1>
      <div class="stats"><p>Published: 2021-03-04 Updated: 2021-03-05 Words: 1,234,567 Chapters: 4/? Comments: 10 Kudos: 20 Bookmarks: 3 Hits: 4,567</p></div>
    </div></body></html>"""
    result = parse_html(html.encode("utf-8"))
    assert result["words"] == 1234567
    assert result["chapters_current"] == 4
    assert "chapters_total" not in result
    assert result["completed"] is False
    assert result["comments"] == 10
    assert result["kudos"] == 20
    assert result["bookmarks"] == 3
    assert result["hits"] == 4567


def test_xhtml_preface_with_summary_label_and_bom():
    html = """<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><body><div id="preface">
<h1>XHTML 前言</h1>
<p class="byline">by <a href="/users/x">Author X</a></p>
<div class="meta"><dl class="tags"><dt>Fandom</dt><dd>Fandom X</dd></dl></div>
<div class="stats"><p>Published: 2024-04-05 Completed: 2024-04-06 Words: 500 Chapters: 1/1</p></div>
<p>Summary:</p>
<blockquote><p>XHTML summary.</p></blockquote>
<div class="notes"><p>Notes:</p><blockquote>Notes 不读取。</blockquote></div>
</div></body></html>"""
    result = parse_html(html.encode("utf-8-sig"))
    assert result["title"] == "XHTML 前言"
    assert result["authors"] == ["Author X"]
    assert result["fandoms"] == ["Fandom X"]
    assert result["published_date"] == "2024-04-05"
    assert result["completed_date"] == "2024-04-06"
    assert result["words"] == 500
    assert result["chapters_current"] == 1
    assert result["chapters_total"] == 1
    assert result["completed"] is True
    assert result["summary"] == "XHTML summary."
    assert "work_id" not in result
    assert "Notes 不读取" not in json.dumps(result, ensure_ascii=False)


def test_web_missing_fields_and_untrusted_work_id():
    html = """<html><body>
      <h1>Outside Heading Should Not Be Used</h1>
      <div id="workskin"><div class="preface">
        <h2 class="title"><a href="https://example.invalid/works/42">Only Title</a></h2>
        <h3 class="byline"><a rel="author" href="/users/solo">Solo</a></h3>
      </div></div>
    </body></html>"""
    result = parse_html(html.encode("utf-8"))
    assert result["title"] == "Only Title"
    assert result["authors"] == ["Solo"]
    assert "work_id" not in result
    assert "source_url" not in result
    assert "summary" not in result
    assert "completed" not in result
    assert "fandoms" not in result
    assert_contract_shape(result)


@pytest.mark.parametrize(
    ("message", "expected"),
    [
        ('<a href="https://evil.invalid/works/123">bad</a>', None),
        ('<a href="/works/0">bad</a>', None),
        ('<a href="/series/123">bad</a>', None),
        ("nothing to see here 123", None),
        ('<a href="/works/777/chapters/2?view=1">ok</a>', "777"),
        ('<a href="https://archiveofourown.org/works/888/">ok</a>', "888"),
        ("link https://archiveofourown.org/works/999 plain", "999"),
        (
            '<a href="/works/111">one</a> <a href="/works/222">two</a>',
            None,
        ),
    ],
)
def test_work_id_only_from_trustworthy_links(message, expected):
    html = f"""<html><body><div id="preface">
      <p class="message">{message}</p>
      <h1>Work</h1>
      <h2 class="byline"><a href="/users/a">A</a></h2>
    </div></body></html>"""
    result = parse_html(html.encode("utf-8"))
    if expected is None:
        assert "work_id" not in result
        assert "source_url" not in result
    else:
        assert result["work_id"] == expected
        assert result["source_url"] == f"https://archiveofourown.org/works/{expected}"


def test_invalid_html_still_parses_metadata():
    html = """<html><body><div id="workskin"><div class="preface">
      <h2 class="title"><a href="/works/555">Broken <b>Title</a></h2>
      <div class="summary"><h3>Summary:</h3><blockquote><p>First line<p>Second line</blockquote>
      </div>
    </div>
    <div id="chapters"><p>chapter without closing tags
    </body></html>"""
    result = parse_html(html.encode("utf-8"))
    assert result["work_id"] == "555"
    assert result["title"] == "Broken Title"
    assert result["summary"] == "First line\nSecond line"
    assert_contract_shape(result)


def test_notes_only_is_not_summary():
    html = """<html><body><div id="preface">
      <h1>No Summary</h1>
      <div class="meta"><dl class="tags"><dt>Fandom</dt><dd>F</dd></dl></div>
      <div class="notes"><h3>Notes:</h3><blockquote><p>Only notes here.</p></blockquote></div>
    </div></body></html>"""
    result = parse_html(html.encode("utf-8"))
    assert result["title"] == "No Summary"
    assert "summary" not in result


def test_summary_keeps_inline_markup_text():
    html = """<html><body><div id="preface">
      <h1>Inline</h1>
      <div class="meta"><dl class="tags"><dt>Fandom</dt><dd>F</dd></dl></div>
      <div class="summary"><blockquote>
        <p>Hello <em>world</em>! <a href="/works/1">Link</a>.</p>
        <p>Second<br>line</p>
      </blockquote></div>
    </div></body></html>"""
    result = parse_html(html.encode("utf-8"))
    assert result["summary"] == "Hello world! Link.\nSecond\nline"


@pytest.mark.parametrize(
    "payload",
    [
        b"",
        b"   \n",
        b"<html><head><title>Only title</title></head></html>",
        b"<html><body><h1>Title</h1><p class=\"byline\">By A</p></body></html>",
        b"<html><body><div class=\"summary\"><blockquote>Text</blockquote></div></body></html>",
        b"<html><body><div id=\"preface\"><h1>Just a heading</h1></div></body></html>",
        b"<html><head><link rel=\"canonical\" href=\"https://archiveofourown.org/works/1\"></head><body><h1>Title</h1></body></html>",
        b"<html><head><meta property=\"og:url\" content=\"https://archiveofourown.org/works/1\"></head><body><h1>Title</h1></body></html>",
    ],
)
def test_non_work_bodyless_and_heading_only_rejected(payload):
    with pytest.raises(ValueError):
        parse_html(payload)


def test_non_utf8_rejected():
    with pytest.raises(ValueError):
        parse_html(b"<html><body>\xff\xfe</body></html>")


def test_download_template_stats_pair_without_classes():
    html = """<html><head><title>Download</title></head><body>
    <div id="preface">
      <h1>Template Shape</h1>
      <div class="meta">
        <dl class="tags">
          <dt>Fandom:</dt><dd><a href="/tags/1">Fandom X</a></dd>
          <dt>Stats:</dt><dd>Published: 2025-01-02 Updated: 2025-01-05 Words: 1,234 Chapters: 2/?</dd>
        </dl>
      </div>
      <div class="summary"><h3>Summary:</h3>
        <blockquote><p>Published: 1999-01-01 Words: 99,999 Chapters: 9/9</p></blockquote>
      </div>
    </div></body></html>"""
    result = parse_html(html.encode("utf-8"))
    assert result["fandoms"] == ["Fandom X"]
    assert result["published_date"] == "2025-01-02"
    assert result["updated_date"] == "2025-01-05"
    assert result["words"] == 1234
    assert result["chapters_current"] == 2
    assert "chapters_total" not in result
    assert result["completed"] is False
    assert "completed_date" not in result
    assert result["summary"] == "Published: 1999-01-01 Words: 99,999 Chapters: 9/9"
    assert_contract_shape(result)


def test_download_template_stats_pair_completed():
    html = """<html><body><div id="preface">
      <h1>Done</h1>
      <div class="meta"><dl class="tags">
        <dt>Stats:</dt><dd>Published: 2025-02-01 Completed: 2025-03-01 Words: 42 Chapters: 3/3</dd>
      </dl></div>
    </div></body></html>"""
    result = parse_html(html.encode("utf-8"))
    assert result["published_date"] == "2025-02-01"
    assert result["completed_date"] == "2025-03-01"
    assert result["words"] == 42
    assert result["chapters_current"] == 3
    assert result["chapters_total"] == 3
    assert result["completed"] is True


def test_stats_like_blockquote_text_ignored():
    html = """<html><body><div id="preface">
      <h1>No Real Stats</h1>
      <div class="meta"><dl class="tags"><dt>Fandom</dt><dd>Fandom X</dd></dl></div>
      <div class="summary"><h3>Summary:</h3>
        <blockquote><p>Published: 1999-01-01 Words: 99,999 Chapters: 9/9</p></blockquote>
      </div>
      <blockquote class="stats"><p>Updated: 1999-01-02 Chapters: 8/?</p></blockquote>
    </div></body></html>"""
    result = parse_html(html.encode("utf-8"))
    assert result["title"] == "No Real Stats"
    assert result["summary"] == "Published: 1999-01-01 Words: 99,999 Chapters: 9/9"
    for field in (
        "published_date",
        "updated_date",
        "completed_date",
        "words",
        "chapters_current",
        "chapters_total",
        "completed",
    ):
        assert field not in result


def _web_document(title_href=None, head_extra="", body_extra=""):
    title_inner = f'<a href="{title_href}">Web Title</a>' if title_href else "Web Title"
    return f"""<html><head><title>Shell</title><meta charset="utf-8">{head_extra}</head><body>
      <div id="workskin"><div class="preface">
        <h2 class="title">{title_inner}</h2>
        <h3 class="byline"><a href="/users/a">Author</a></h3>
      </div></div>{body_extra}
    </body></html>"""


@pytest.mark.parametrize(
    ("head_extra", "expected"),
    [
        (
            '<link rel="canonical" href="https://archiveofourown.org/works/4242">',
            "4242",
        ),
        ('<link rel="canonical" href="/works/5555/">', "5555"),
        (
            '<meta property="og:url" content="https://archiveofourown.org/works/4343">',
            "4343",
        ),
        (
            '<link rel="canonical" href="https://example.invalid/works/1">',
            None,
        ),
    ],
)
def test_web_head_canonical_and_og_url_work_id(head_extra, expected):
    result = parse_html(_web_document(head_extra=head_extra).encode("utf-8"))
    if expected is None:
        assert "work_id" not in result
        assert "source_url" not in result
    else:
        assert result["work_id"] == expected
        assert result["source_url"] == f"https://archiveofourown.org/works/{expected}"


def test_web_head_canonical_agrees_with_title_link():
    head = (
        '<link rel="canonical" href="https://archiveofourown.org/works/777">'
        '<meta property="og:url" content="https://archiveofourown.org/works/777">'
    )
    result = parse_html(
        _web_document(title_href="/works/777", head_extra=head).encode("utf-8")
    )
    assert result["work_id"] == "777"


@pytest.mark.parametrize(
    ("title_href", "head_extra"),
    [
        (
            None,
            '<link rel="canonical" href="/works/111">'
            '<meta property="og:url" content="/works/222">',
        ),
        (
            "/works/111",
            '<link rel="canonical" href="/works/222">',
        ),
        (
            None,
            '<link rel="canonical" href="/works/111">'
            '<link rel="canonical" href="/works/222">',
        ),
    ],
)
def test_web_conflicting_canonical_ids_rejected(title_href, head_extra):
    with pytest.raises(ValueError):
        parse_html(
            _web_document(title_href=title_href, head_extra=head_extra).encode("utf-8")
        )


def test_head_canonical_not_used_in_body_or_download():
    body_extra = (
        '<div id="chapters"><link rel="canonical" href="/works/999">'
        '<meta property="og:url" content="/works/888"></div>'
    )
    result = parse_html(_web_document(body_extra=body_extra).encode("utf-8"))
    assert "work_id" not in result

    download = """<html><head>
      <link rel="canonical" href="https://archiveofourown.org/works/999">
      <meta property="og:url" content="https://archiveofourown.org/works/888">
    </head><body><div id="preface">
      <h1>Download Only</h1>
      <h2 class="byline"><a href="/users/a">Author</a></h2>
      <p class="message"><a href="/works/321">This work</a></p>
    </div></body></html>"""
    result = parse_html(download.encode("utf-8"))
    assert result["work_id"] == "321"

    no_message = download.replace(
        '<p class="message"><a href="/works/321">This work</a></p>', ""
    )
    result = parse_html(no_message.encode("utf-8"))
    assert "work_id" not in result


def test_summary_cannot_cross_into_notes_or_body():
    head = b'<div id="preface"><h1>T</h1><div class="byline">by A</div><p>Summary:</p>'
    assert not parse_html(head + b'<p>Notes:</p><blockquote>PRIVATE</blockquote></div>').get("summary")
    data = head + b'<blockquote>OK<div id="chapters">BODY</div></blockquote></div>'
    assert parse_html(data)["summary"] == "OK"


def test_review_notes_gifts_and_nested_labels():
    data = b"""<div id="preface"><h1>T</h1><div class="byline">
    <a rel="author">Writer</a> for <a>Gift</a></div>
    <div id="notes"><p>Words: 999</p><div class="summary"><blockquote>NOTE</blockquote></div></div>
    <blockquote><p>Summary:</p><blockquote>QUOTED NOTE</blockquote></blockquote></div>"""
    row = parse_html(data)
    assert row["authors"] == ["Writer"]
    assert "words" not in row and "summary" not in row
