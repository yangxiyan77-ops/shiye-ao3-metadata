"""离线列表页解析测试；全部使用合成 HTML。"""

import re

import pytest

from ao3meta.cleaning import OUTPUT_FIELDS, normalize
from ao3meta.listing import parse_listing
from ao3meta.schema import FIELDS, build

DEFAULT_STATS = {
    "language": "English",
    "words": "1,234",
    "chapters": "2/2",
    "comments": "4",
    "kudos": "5",
    "bookmarks": "6",
    "hits": "7,890",
}
STAT_LABELS = {
    "language": "Language:",
    "words": "Words:",
    "chapters": "Chapters:",
    "comments": "Comments:",
    "kudos": "Kudos:",
    "bookmarks": "Bookmarks:",
    "hits": "Hits:",
}
DEFAULT_TAGS = (
    ("warnings", ("No Archive Warnings Apply",)),
    ("relationships", ("A/B",)),
    ("characters", ("Alice", "Bob")),
    ("freeforms", ("Fluff", "Hurt/Comfort")),
)


def _tags_html(items, extra=""):
    parts = []
    for index, (kind, values) in enumerate(items):
        anchors = ", ".join(
            f'<a class="tag" href="/tags/{kind}{index}-{n}">{value}</a>'
            for n, value in enumerate(values)
        )
        if kind == "warnings":
            anchors = f"<strong>{anchors}</strong>"
        parts.append(f'<li class="{kind}">{anchors}</li>')
    return f'<ul class="tags commas">{"".join(parts)}{extra}</ul>'


def _stats_html(stats):
    cells = []
    for key, value in stats.items():
        cells.append(
            f'<dt class="{key}">{STAT_LABELS[key]}</dt><dd class="{key}">{value}</dd>'
        )
    return f'<dl class="stats">{"".join(cells)}</dl>'


def _card(
    *,
    work_id="12345",
    title="Synthetic Work",
    heading_html=None,
    authors_html=' by <a rel="author" href="/users/writer">Writer One</a>',
    fandoms=("Fandom One", "Fandom Two"),
    fandoms_html=None,
    rating_text="Teen And Up Audiences",
    rating_class="rating-teen",
    warning_text="No Archive Warnings Apply",
    warning_class="warning-no",
    category_text="Gen",
    category_class="category-gen",
    complete_class="complete-yes",
    complete_text="Complete Work",
    required_html=None,
    tags=None,
    tags_html=None,
    stats=None,
    datetime_html='<p class="datetime">05 Feb 2024</p>',
    summary_html=(
        '<blockquote class="userstuff summary">'
        "<p>First <em>line</em>.</p><p>Second<br>line.</p></blockquote>"
    ),
    series_html="",
    extra_html="",
    card_class="work blurb group",
):
    if heading_html is None:
        heading_html = f'<a href="/works/{work_id}">{title}</a>{authors_html}'
    if fandoms_html is None:
        if fandoms is False:
            fandoms_html = ""
        else:
            anchors = "".join(
                f'<a class="tag" href="/tags/fandom{i}">{name}</a>'
                for i, name in enumerate(fandoms)
            )
            fandoms_html = (
                '<h5 class="fandoms heading">'
                f'<span class="landmark">Fandoms:</span>{anchors}</h5>'
            )
    if required_html is None:
        required_html = f"""<ul class="required-tags">
          <li><a class="help symbol" href="/help/1"><span class="{rating_class} rating"><span class="text">{rating_text}</span></span></a></li>
          <li><a class="help symbol" href="/help/2"><span class="{warning_class} warnings"><span class="text">{warning_text}</span></span></a></li>
          <li><a class="help symbol" href="/help/3"><span class="{category_class} category"><span class="text">{category_text}</span></span></a></li>
          <li><a class="help symbol" href="/help/4"><span class="{complete_class} iswip"><span class="text">{complete_text}</span></span></a></li>
        </ul>"""
    elif required_html is False:
        required_html = ""
    if tags_html is None:
        if tags is False:
            tags_html = ""
        else:
            if tags is None:
                tags = (
                    ("warnings", (warning_text,)),
                    ("relationships", ("A/B",)),
                    ("characters", ("Alice", "Bob")),
                    ("freeforms", ("Fluff", "Hurt/Comfort")),
                )
            tags_html = _tags_html(tags)
    if stats is None:
        stats = dict(DEFAULT_STATS)
    stats_html = _stats_html(stats) if stats is not False else ""
    if datetime_html is False:
        datetime_html = ""
    if summary_html is False:
        summary_html = ""
    return f"""<li class="{card_class}" role="article">
      <div class="header module">
        <h4 class="heading">{heading_html}</h4>
        {fandoms_html}
        {required_html}
        {datetime_html}
      </div>
      <h6 class="landmark heading">Tags</h6>
      {tags_html}
      <h6 class="landmark heading">Summary</h6>
      {summary_html}
      {stats_html}
      {series_html}
      {extra_html}
    </li>"""


def _listing(cards, *, kind="fandom", heading=None, extra=""):
    if heading is None:
        heading = (
            '1 - 20 of 40 Works in <a class="tag" href="/tags/1">Fandom One</a>'
            if kind == "fandom"
            else "1 - 20 of 40 Works"
        )
    if kind == "fandom":
        filters = (
            '<form id="work-filters" action="/works">'
            '<input type="hidden" name="tag_id" value="1"></form>'
        )
    else:
        filters = '<form id="work-filters" action="/works/search"></form>'
    return f"""<html><body>
      <div id="main" class="works-index filtered region">
        <h2 class="heading">{heading}</h2>
        {filters}
        <ol class="work index group">{cards}</ol>
        {extra}
      </div>
    </body></html>""".encode("utf-8")


def _single(raw_html):
    result = parse_listing(raw_html)
    assert result is not None
    kind, cards = result
    assert len(cards) == 1
    assert cards[0] is not None
    return kind, cards[0]


def test_fandom_listing_real_structure_and_all_fields():
    card = _card(
        category_text="F/F, M/M, Gen",
        category_class="category-multi",
        fandoms=("Fandom One", "Café 宇宙"),
        series_html=(
            '<ul class="series">'
            '<li>Part <strong>1</strong> of <a href="/series/11">Series Alpha</a></li>'
            '<li>Part <strong>2</strong> of <a href="/series/12">Series Beta</a></li>'
            "</ul>"
        ),
    )
    kind, raw = _single(_listing(card, kind="fandom"))
    assert kind == "fandom"
    assert raw["work_id"] == "12345"
    assert raw["source_url"] == "https://archiveofourown.org/works/12345"
    assert raw["title"] == "Synthetic Work"
    assert raw["authors"] == ["Writer One"]
    assert raw["fandoms"] == ["Fandom One", "Café 宇宙"]
    assert raw["rating"] == "Teen And Up Audiences"
    assert raw["archive_warnings"] == ["No Archive Warnings Apply"]
    assert raw["categories"] == ["F/F", "M/M", "Gen"]
    assert raw["relationships"] == ["A/B"]
    assert raw["characters"] == ["Alice", "Bob"]
    assert raw["additional_tags"] == ["Fluff", "Hurt/Comfort"]
    assert raw["language"] == "English"
    assert raw["updated_date"] == "2024-02-05"
    assert raw["words"] == 1234
    assert raw["chapters_current"] == 2
    assert raw["chapters_total"] == 2
    assert raw["completed"] is True
    assert raw["series"] == ["Series Alpha", "Series Beta"]
    assert raw["summary"] == "First line.\nSecond\nline."
    assert raw["comments"] == 4
    assert raw["kudos"] == 5
    assert raw["bookmarks"] == 6
    assert raw["hits"] == 7890
    assert raw["_warnings"] == []
    assert "published_date" not in raw and "completed_date" not in raw
    assert set(raw) - {"_warnings"} <= set(FIELDS)
    assert re.fullmatch(r"[0-9]+", raw["work_id"])

    cleaned = normalize(raw)
    assert list(cleaned) == list(OUTPUT_FIELDS)
    assert "_warnings" not in cleaned
    assert cleaned["summary"] == "First line. Second line."
    assert cleaned["published_date"] is None and cleaned["completed_date"] is None
    assert cleaned["categories"] == ["F/F", "M/M", "Gen"]
    assert cleaned["series"] == ["Series Alpha", "Series Beta"]
    assert cleaned["chapters_total"] == 2 and cleaned["completed"] is True
    assert type(cleaned["completed"]) is bool
    assert type(cleaned["words"]) is int
    assert all(type(item) is str for item in cleaned["additional_tags"])
    meta = build(cleaned)
    assert meta.work_id == "12345"
    assert meta.source_url == "https://archiveofourown.org/works/12345"
    assert meta.title == "Synthetic Work"
    assert "_warnings" not in meta.to_dict()


def test_search_listing_and_empty_results():
    kind, cards = parse_listing(
        _listing(_card(work_id="77", title="Search Hit"), kind="search")
    )
    assert kind == "search" and len(cards) == 1
    assert cards[0]["work_id"] == "77"

    empty_search = _listing("", kind="search")
    assert parse_listing(empty_search) == ("search", [])

    empty_fandom = _listing("", kind="fandom")
    assert parse_listing(empty_fandom) == ("fandom", [])

    tag_filter_only = _listing(
        _card(work_id="88", title="Fandom via filter"),
        kind="search",
        heading="Works",
    ).replace(b'<form id="work-filters" action="/works/search"></form>',
              b'<form id="work-filters" action="/works"><input type="hidden" name="tag_id" value="5"></form>')
    assert parse_listing(tag_filter_only)[0] == "fandom"


def test_multi_author_gift_recipient_and_anonymous():
    heading = (
        '<a href="/works/700">Coauthored</a> by '
        '<a rel="author" href="/users/a">Author A</a> and '
        '<a rel="author" href="/users/b">Author B</a> for '
        '<a href="/users/gift">Gift Recipient</a><!-- do not cache -->'
    )
    raw = _single(_listing(_card(work_id="700", heading_html=heading)))[1]
    assert raw["title"] == "Coauthored"
    assert raw["authors"] == ["Author A", "Author B"]

    anonymous_heading = '<a href="/works/701">Anonymous Work</a> by Anonymous'
    raw = _single(
        _listing(
            _card(
                work_id="701",
                heading_html=anonymous_heading,
                card_class="anonymous work blurb group",
            )
        )
    )[1]
    assert raw["title"] == "Anonymous Work"
    assert raw["authors"] == ["Anonymous"]

    plain_heading = '<a href="/works/702">Plain Authors</a> by Author C, Author D'
    raw = _single(_listing(_card(work_id="702", heading_html=plain_heading)))[1]
    assert raw["authors"] == ["Author C", "Author D"]

    unicode_heading = '<a href="/works/703">Cafe\u0301 Work</a> by Writer'
    raw = _single(_listing(_card(work_id="703", heading_html=unicode_heading)))[1]
    assert normalize(raw)["title"] == "Café Work"


def test_categories_split_warnings_and_rating_exact_text():
    rules = {
        "rating_text": "Explicit",
        "rating_class": "rating-explicit",
        "warning_text": (
            "Graphic Depictions Of Violence, Major Character Death, Underage"
        ),
        "warning_class": "warning-yes",
        "category_text": "F/F, M/M, Gen",
        "category_class": "category-multi",
        "tags": (
            ("warnings", (
                "Graphic Depictions Of Violence",
                "Major Character Death",
                "Underage",
            )),
            ("relationships", ("A/B",)),
            ("characters", ("Alice",)),
            ("freeforms", ("Angst",)),
        ),
    }
    raw = _single(_listing(_card(**rules)))[1]
    assert raw["rating"] == "Explicit"
    assert raw["categories"] == ["F/F", "M/M", "Gen"]
    assert raw["archive_warnings"] == [
        "Graphic Depictions Of Violence",
        "Major Character Death",
        "Underage",
    ]

    fallback = _card(
        work_id="202",
        rating_text="Not Rated",
        rating_class="rating-notrated",
        warning_text="Creator Chose Not To Use Archive Warnings",
        warning_class="warning-choosenotto",
        category_text="Other",
        category_class="category-other",
        tags=False,
    )
    raw = _single(_listing(fallback))[1]
    assert raw["rating"] == "Not Rated"
    assert raw["categories"] == ["Other"]
    assert raw["archive_warnings"] == ["Creator Chose Not To Use Archive Warnings"]

    fallback_multi = _card(
        work_id="203",
        warning_text="Major Character Death, Underage",
        warning_class="warning-yes",
        tags=False,
    )
    raw = _single(_listing(fallback_multi))[1]
    assert raw["archive_warnings"] == ["Major Character Death", "Underage"]


def test_counts_missing_are_none_not_zero_and_zero_is_kept():
    stats = {"language": "English", "words": "0", "chapters": "3/?"}
    card = _card(
        work_id="300",
        stats=stats,
        complete_class="complete-no",
        complete_text="Work in Progress",
        tags=False,
        required_html=None,
    )
    raw = _single(_listing(card))[1]
    assert raw["words"] == 0
    assert "chapters_total" not in raw
    assert raw["chapters_current"] == 3
    assert raw["completed"] is False
    for field in ("comments", "kudos", "bookmarks", "hits"):
        assert field not in raw
    cleaned = normalize(raw)
    assert cleaned["words"] == 0
    assert cleaned["chapters_total"] is None
    assert cleaned["completed"] is False
    for field in ("comments", "kudos", "bookmarks", "hits"):
        assert cleaned[field] is None

    zero_stats = {
        "language": "English",
        "words": "10",
        "chapters": "2/2",
        "comments": "0",
        "kudos": "0",
        "bookmarks": "0",
        "hits": "0",
    }
    raw = _single(_listing(_card(work_id="301", stats=zero_stats)))[1]
    for field in ("comments", "kudos", "bookmarks", "hits"):
        assert raw[field] == 0
        assert normalize(raw)[field] == 0


def test_chapter_tokens_completion_and_indicator_mismatch():
    cases = [
        ("3/?", "complete-no", 3, None, False, []),
        ("3/4", "complete-no", 3, 4, False, []),
        ("4/4", "complete-yes", 4, 4, True, []),
        ("4/4", "complete-no", 4, 4, True, ["completion_mismatch"]),
        ("3/?", "complete-yes", 3, None, False, ["completion_mismatch"]),
    ]
    for chapters, complete_class, current, total, completed, warnings in cases:
        card = _card(
            work_id="400",
            stats={
                "language": "English",
                "words": "10",
                "chapters": chapters,
            },
            complete_class=complete_class,
            complete_text="Complete Work" if complete_class == "complete-yes" else "Work in Progress",
        )
        raw = _single(_listing(card))[1]
        assert raw["chapters_current"] == current
        if total is None:
            assert "chapters_total" not in raw
        else:
            assert raw["chapters_total"] == total
        assert raw["completed"] is completed
        assert raw["_warnings"] == warnings

    anchored = _card(
        work_id="401",
        stats={
            "language": "English",
            "words": "10",
            "chapters": '<a href="/works/401/chapters/3">3</a>/?',
        },
        complete_class="complete-no",
        complete_text="Work in Progress",
    )
    raw = _single(_listing(anchored))[1]
    assert raw["work_id"] == "401"
    assert raw["chapters_current"] == 3
    assert "chapters_total" not in raw
    assert raw["completed"] is False


def test_p_datetime_maps_only_to_updated_date():
    stats = {
        "language": "English",
        "words": "10",
        "chapters": "2/2",
    }
    published_label = _card(
        work_id="500",
        datetime_html='<p class="datetime">Published: 2024-03-01</p>',
        stats=stats,
    )
    raw = _single(_listing(published_label))[1]
    assert raw["updated_date"] == "2024-03-01"
    assert "published_date" not in raw and "completed_date" not in raw
    cleaned = normalize(raw)
    assert cleaned["updated_date"] == "2024-03-01"
    assert cleaned["published_date"] is None
    assert cleaned["completed_date"] is None
    assert cleaned["completed"] is True

    completed_label = _card(
        work_id="501",
        datetime_html='<p class="datetime">Completed: 5 February 2024</p>',
        stats={"language": "English", "words": "10", "chapters": "2/4"},
        complete_class="complete-no",
        complete_text="Work in Progress",
    )
    raw = _single(_listing(completed_label))[1]
    assert raw["updated_date"] == "2024-02-05"
    assert "published_date" not in raw and "completed_date" not in raw
    assert raw["completed"] is False

    unparsed = _card(
        work_id="502",
        datetime_html='<p class="datetime">sometime soon</p>',
        stats=stats,
    )
    raw = _single(_listing(unparsed))[1]
    assert "updated_date" not in raw
    assert raw["_warnings"] == ["datetime_unparsed"]


def test_series_summary_and_user_content_isolation():
    summary = (
        '<blockquote class="userstuff summary">'
        "<p>Hits: 999</p><p>Published: 2024-01-01</p>"
        '<p><a class="tag" href="/works/999">Fake</a></p></blockquote>'
    )
    series = (
        '<ul class="series">'
        '<li>Part <strong>1</strong> of <a href="/series/1">Series Alpha</a></li>'
        '<li>Part <strong>2</strong> of <a href="/series/2">Series Beta</a></li>'
        "</ul>"
    )
    card = _card(
        work_id="600",
        summary_html=summary,
        series_html=series,
        stats={
            "language": "English",
            "words": "10",
            "chapters": "2/2",
            "hits": "5",
        },
    )
    raw = _single(_listing(card))[1]
    assert raw["work_id"] == "600"
    assert raw["hits"] == 5
    assert "published_date" not in raw and "completed_date" not in raw
    assert raw["series"] == ["Series Alpha", "Series Beta"]
    assert raw["summary"] == "Hits: 999\nPublished: 2024-01-01\nFake"
    assert raw["additional_tags"] == ["Fluff", "Hurt/Comfort"]
    assert raw["_warnings"] == []


def test_work_link_trust_conflicts_and_card_isolation():
    link = (
        '<a href="/works/555/chapters/2?view_adult=true">Chapter Link</a>'
        ' by <a rel="author" href="/users/a">Author A</a>'
    )
    raw = _single(
        _listing(
            _card(
                work_id="555",
                heading_html=link,
                stats={
                    "language": "English",
                    "words": "10",
                    "chapters": '<a href="/works/555#comments">2</a>/2',
                },
            )
        )
    )[1]
    assert raw["work_id"] == "555"
    assert raw["source_url"] == "https://archiveofourown.org/works/555"
    assert raw["title"] == "Chapter Link"

    untrusted_heading = (
        '<a href="https://example.invalid/works/42">Untrusted</a>'
        ' by <a rel="author" href="/users/a">Author A</a>'
    )
    raw = _single(_listing(_card(work_id="", heading_html=untrusted_heading)))[1]
    assert raw["title"] == "Untrusted"
    assert "work_id" not in raw and "source_url" not in raw

    zero_heading = '<a href="/works/0">Zero</a> by Anonymous'
    raw = _single(_listing(_card(work_id="", heading_html=zero_heading)))[1]
    assert "work_id" not in raw

    good_one = _card(work_id="100", title="Good One")
    good_two = _card(work_id="200", title="Good Two")
    conflict_heading = (
        '<a href="/works/1">Conflict</a> by <a rel="author" href="/users/a">A</a>'
    )
    conflict_stats = {
        "language": "English",
        "words": "10",
        "chapters": "2/2",
        "kudos": '<a href="/works/2#kudos">5</a>',
    }
    conflict_card = _card(
        work_id="1", heading_html=conflict_heading, stats=conflict_stats
    )
    malformed = '<li class="work blurb group"></li>'
    kind, cards = parse_listing(
        _listing(good_one + conflict_card + malformed + good_two)
    )
    assert kind == "fandom"
    assert len(cards) == 4
    assert cards[0]["work_id"] == "100"
    assert cards[1] is None
    assert cards[2] is None
    assert cards[3]["work_id"] == "200"

    two_titles = '<a href="/works/1">One</a> <a href="/works/2">Two</a>'
    kind, cards = parse_listing(
        _listing(_card(work_id="1", heading_html=two_titles))
    )
    assert kind == "fandom" and cards == [None]


def test_folded_and_truncated_tag_warnings():
    tags_html = (
        '<ul class="tags commas">'
        '<li class="warnings"><strong><a class="tag">No Archive Warnings Apply</a></strong></li>'
        '<li class="freeforms hidden"><a class="tag">Hidden Tag</a></li>'
        '<li class="freeforms"><a class="tag">Long Tag...</a></li>'
        "</ul>"
    )
    raw = _single(_listing(_card(tags_html=tags_html)))[1]
    assert raw["additional_tags"] == ["Hidden Tag", "Long Tag..."]
    assert raw["_warnings"] == ["folded_tags", "truncated_tags"]
    assert all(re.fullmatch(r"[a-z_]+", code) for code in raw["_warnings"])
    assert "Hidden Tag" not in " ".join(raw["_warnings"])

    control = _card(
        work_id="801",
        extra_html='<button class="show-more">Show more tags</button>',
    )
    raw = _single(_listing(control))[1]
    assert raw["_warnings"] == ["folded_tags"]

    normal = _single(_listing(_card(work_id="802")))[1]
    assert normal["_warnings"] == []


def test_missing_optional_blocks_still_normalize():
    card = _card(
        work_id="900",
        required_html=False,
        tags=False,
        stats={"language": "English", "words": "10", "chapters": "2/2"},
        datetime_html=False,
        summary_html=False,
        fandoms=False,
    )
    raw = _single(_listing(card))[1]
    for field in (
        "fandoms",
        "rating",
        "archive_warnings",
        "categories",
        "relationships",
        "characters",
        "additional_tags",
        "updated_date",
        "summary",
    ):
        assert field not in raw
    cleaned = normalize(raw)
    for field in (
        "fandoms",
        "rating",
        "archive_warnings",
        "categories",
        "relationships",
        "characters",
        "additional_tags",
        "updated_date",
        "summary",
        "published_date",
        "completed_date",
        "kudos",
        "hits",
        "bookmarks",
        "comments",
    ):
        assert cleaned[field] is None
    assert cleaned["completed"] is True


def test_non_listing_and_invalid_input_return_none():
    assert parse_listing(b"") is None
    assert parse_listing(b"   \n\t") is None
    assert parse_listing(b"\xff\xfe") is None
    assert parse_listing(b"<html><body><h1>Just a page</h1></body></html>") is None
    download = (
        b"<html><body><div id='preface'><h1>Download</h1>"
        b"<p class='message'><a href='/works/1'>x</a></p></div>"
        b"<div id='chapters'>BODY</div></body></html>"
    )
    assert parse_listing(download) is None
    with pytest.raises(ValueError):
        parse_listing("<html></html>")
