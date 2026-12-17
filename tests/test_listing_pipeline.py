"""合成跨页列表、单篇与 EPUB 端到端回归。"""
import csv
import json
import os
import subprocess
import sys
from pathlib import Path

import pytest

from ao3meta.pipeline import extract_file, process, read_records
from ao3meta.schema import FIELDS, LIST_FIELDS, COUNT_FIELDS
from test_integration import SAMPLE, make_epub


def card(wid, hits=0):
    return f"""<li id="work_{wid}" class="work blurb group">
    <div class="header module">
      <h4 class="heading"><a href="/works/{wid}">Fixture {wid}</a>
        by <a rel="author" href="/users/abc">abc</a></h4>
      <h5 class="fandoms heading"><a class="tag">甲</a><a class="tag">β</a></h5>
      <p class="datetime">12 Mar 2025</p>
    </div>
    <ul class="tags commas"><li class="freeforms"><a class="tag">X, Y</a></li></ul>
    <dl class="stats"><dd class="language">English</dd><dd class="words">1,234</dd>
    <dd class="chapters">2/?</dd><dd class="hits">{hits}</dd></dl></li>"""


def page(path, cards, kind="index"):
    path.write_text(f"""<html><body><div id="main" class="works-{kind} region">
      <ol class="work index group">{cards}</ol></div></body></html>""", encoding="utf-8")
    return path


def run_cli(*args):
    return subprocess.run([sys.executable, "-m", "ao3meta", *map(str, args)],
                          capture_output=True, timeout=20)


def test_multiple_pages_short_last_duplicate_and_unknown_total(tmp_path):
    first = page(tmp_path / "a.html", "".join(card(i) for i in range(1, 21)))
    last = page(tmp_path / "b.htm", card(20, 101) + card(21), "search")
    os.utime(first, (100, 100))
    os.utime(last, (200, 200))
    with pytest.raises(ValueError, match="process"):
        extract_file(first)
    batch = process([tmp_path])
    assert batch.cards == 22 and batch.files == 2 and batch.failed == 0
    assert len(batch.rows) == 21 and batch.duplicates == 1
    assert batch.rows[0].hits == 0 and batch.rows[0].comments is None
    assert batch.rows[19].hits == 101 and batch.rows[19].completed is False
    assert batch.rows[19].chapters_total is None and batch.rows[19].published_date is None
    assert batch.rows[19].updated_date == "2025-03-12"
    info = batch.provenance[19]
    assert info["conflicts"] == ["hits"] and "conflict_hits" in info["warnings"]
    assert [s["kind"] for s in info["sources"]] == ["fandom", "search"]
    assert info["sources"][info["selected"]["hits"]]["card"] == 1


def test_mixed_inputs_cli_and_provenance(tmp_path):
    book = tmp_path / "a.epub"
    make_epub(book)
    (tmp_path / "b.html").write_bytes(SAMPLE.read_bytes())
    page(tmp_path / "c.html", card(987654321012, 77) + card(444))
    detail = tmp_path / "d.html"
    detail.write_text('<head><link rel="canonical" href="https://archiveofourown.org/works/444"></head>'
                      '<dl class="work meta"><dd class="stats">Kudos: 35</dd></dl>'
                      '<div id="workskin"><div class="preface"><h2 class="title">Full</h2>'
                      '</div></div>', encoding="utf-8")
    assert read_records(detail)[0] == "detail"
    assert read_records(tmp_path / "b.html")[0] == "download"
    report = tmp_path / "audit.json"
    out = tmp_path / "library.json"
    result = run_cli(tmp_path, "-o", out, "--provenance", report)
    assert result.returncode == 0 and b"duplicates=3" in result.stderr
    rows = json.loads(out.read_text("utf-8"))
    assert len(rows) == 2
    assert rows[0]["title"] == "星图 · Synthetic" and rows[0]["hits"] == 77
    assert rows[0]["published_date"] == "2025-01-02"
    assert rows[1]["title"] == "Full" and rows[1]["kudos"] == 35
    data = json.loads(report.read_text("utf-8"))
    assert data["cards"] == 2 and data["files"] == 4 and not data["errors"]
    assert len(data["records"][0]["sources"]) == 3
    assert "BODY_SENTINEL" not in str(data) and "summary" not in data["records"][1]["selected"]
    table = tmp_path / "library.csv"
    assert run_cli(tmp_path, "-o", table).returncode == 0
    with table.open("r", encoding="utf-8-sig", newline="") as f:
        for actual, expected in zip(csv.DictReader(f), rows, strict=True):
            assert tuple(actual) == FIELDS
            for key, value in actual.items():
                if key == "extracted_at":
                    continue
                if not value:
                    parsed = None
                elif key in LIST_FIELDS:
                    parsed = json.loads(value)
                elif key in COUNT_FIELDS:
                    parsed = int(value)
                elif key == "completed":
                    parsed = {"False": False, "True": True}[value]
                else:
                    parsed = value
                assert parsed == expected[key] and type(parsed) is type(expected[key])


def test_invalid_card_and_file_isolation_and_browser_assets(tmp_path):
    page(tmp_path / "a.html", card(1) + '<li class="work blurb group">bad</li>' + card(2))
    (tmp_path / "b.html").write_text("<p>invalid</p>", encoding="utf8")
    assets = tmp_path / "a_files"
    assets.mkdir()
    (assets / "saved_resource.html").write_text("<script></script>", encoding="utf8")
    page(assets / "other.html", card(3))
    out = tmp_path / "results.json"
    audit = tmp_path / "audit.json"
    result = run_cli(tmp_path, "-o", out, "--provenance", audit)
    assert result.returncode == 1 and b"failed=2" in result.stderr
    assert [r["work_id"] for r in json.loads(out.read_text(encoding="utf8"))] == ["1", "2", "3"]
    data = json.loads(audit.read_text(encoding="utf8"))
    assert data["skipped_resources"] == 1 and data["cards"] == 4
    assert [e["card"] for e in data["errors"]] == [2, None]


def test_provenance_output_guard(tmp_path):
    target = tmp_path / "out.json"
    assert run_cli(SAMPLE, "-o", target, "--provenance", target).returncode == 2
    other = tmp_path / "old.json"
    other.write_bytes(b"old")
    assert run_cli(SAMPLE, "-o", target, "--provenance", other).returncode == 2
    assert not target.exists() and other.read_bytes() == b"old"


def test_real_card_in_similarly_named_resource_is_kept(tmp_path):
    folder = tmp_path / "book_files"
    folder.mkdir()
    page(folder / "saved_resource.html", card(8))
    batch = process([tmp_path])
    assert batch.skipped_resources == 0 and batch.rows[0].work_id == "8"


def test_detail_or_download_summary_cannot_become_listing(tmp_path):
    path = tmp_path / "download.html"
    data = SAMPLE.read_text(encoding="utf-8").replace(
        "</blockquote>", '<ol class="work index">' + card(9) + "</ol></blockquote>", 1
    )
    path.write_text(data, encoding="utf-8")
    assert read_records(path)[0] == "download"


def test_conflicting_container_id_and_suspected_short_summary(tmp_path):
    invalid = card(8).replace('id="work_8"', 'id="work_9"')
    valid = card(3).replace("</dl>", '</dl><blockquote class="summary">Only…</blockquote>')
    batch = process([page(tmp_path / "a.html", invalid + valid)])
    assert len(batch.rows) == 1 and batch.failed == 1
    assert batch.rows[0].summary == "Only…"
    assert "possible_summary_truncation" in batch.provenance[0]["warnings"]


def test_missing_dd_does_not_steal_a_neighboring_count(tmp_path):
    markup = card(2, 10).replace('<dd class="hits">', '<dt>Kudos:</dt><dt>Hits:</dt><dd class="hits">')
    batch = process([page(tmp_path / "stats.html", markup)])
    assert batch.rows[0].hits == 10 and batch.rows[0].kudos is None


def test_explicit_dates_and_icon_labels(tmp_path):
    markup = card(7).replace('<dl class="stats">', """
        <ul class="required-tags"><li><span class="rating" title="Mature"></span>
        <span class="category" title="Gen, F/M"></span></li></ul>
        <dl class="stats"><dt>Published:</dt><dd>2024-01-01</dd>
        <dt>Completed:</dt><dd>2025-03-12</dd>""").replace("2/?", "2/2")
    row = process([page(tmp_path / "stats.html", markup)]).rows[0]
    assert row.categories == ["Gen", "F/M"] and row.rating == "Mature"
    assert row.published_date == "2024-01-01" and row.completed_date == "2025-03-12"


def test_summary_metadata_boundaries_across_formats(tmp_path):
    payload = '<p>First<!-- internal --> part</p><script>hidden()</script><p>End</p>'
    markup = card(7).replace("</dl>", f'</dl><blockquote class="summary">{payload}</blockquote>')
    path = page(tmp_path / "a.html", markup)
    work = tmp_path / "b.html"
    work.write_text(SAMPLE.read_text(encoding="utf8").replace(
        "合成元数据示例，不对应真实作品。", payload), encoding="utf8")
    batch = process([path, work])
    assert [r.summary for r in batch.rows] == ["First part End"] * 2
