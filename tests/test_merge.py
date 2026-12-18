"""独立于 HTML 布局，验证来源选择和冲突审计。"""
from dataclasses import replace

import pytest

from ao3meta.quality import Snapshot, merge_snapshots
from ao3meta.schema import build


def sample(kind, n, time_ms, **values):
    return Snapshot(build(dict(work_id="42", **values)), kind, n, mtime_ns=time_ms * 1_000_000)


def timed(extracted_at, kind="fandom", n=1, time_ms=10, **values):
    row = replace(build(dict(work_id="42", **values)), extracted_at=extracted_at)
    return Snapshot(row, kind, n, mtime_ns=time_ms * 1_000_000)


def test_complements_preserve_zero_false_and_source():
    full = sample("download", 1, 10, title="A", published_date="2024-02-29",
                  summary="Full", characters=["A", "B"], completed=False)
    card = sample("fandom", 2, 20, title="A", summary="F...", hits=0,
                  characters=["A"], updated_date="2024-03-01")
    (row, audit), = merge_snapshots([card, full])
    assert row.published_date == "2024-02-29" and row.updated_date == "2024-03-01"
    assert row.completed is False and row.hits == 0 and row.comments is None
    assert row.summary == "Full" and row.characters == ["A", "B"]
    assert set(audit["conflicts"]) == {"summary", "characters"}
    assert audit["selected"]["hits"] == 0 and audit["selected"]["summary"] == 1
    assert "comments" not in audit["selected"]


def test_latest_engagement_can_decrease_and_null_does_not_replace():
    old = sample("detail", 1, 100, hits=9, kudos=2, comments=8, bookmarks=5)
    new = sample("search", 2, 200, hits=12, comments=0, bookmarks=3)
    for group in ([new, old], [old, new]):
        (row, audit), = merge_snapshots(group)
        assert (row.hits, row.kudos, row.comments, row.bookmarks) == (12, 2, 0, 3)
        assert set(audit["conflicts"]) == {"comments", "hits", "bookmarks"}


def test_tied_save_times_detail_first_then_first_input():
    a = sample("fandom", 1, 10, hits=1)
    b = sample("search", 2, 10, hits=2)
    c = sample("detail", 3, 10, hits=3)
    assert merge_snapshots([a, b, c])[0][0].hits == 3
    assert merge_snapshots([b, a])[0][0].hits == 2


def test_progress_by_work_date_not_file_time():
    old = sample("epub", 1, 200, updated_date="2024-04-01", chapters_current=1,
                 chapters_total=4, completed=False, words=5)
    new = sample("fandom", 2, 100, updated_date="2024-06-03", chapters_current=4,
                 chapters_total=4, completed=True, words=40)
    (row, audit), = merge_snapshots([old, new])
    assert row.chapters_current == 4 and row.completed is True and row.words == 40
    assert row.completed_date is None and audit["selected"]["completed"] == 1


def test_equal_titles_without_id_do_not_merge():
    x = Snapshot(build({"title": "X"}), "detail", 1)
    assert len(merge_snapshots([x, x, sample("fandom", 2, 1, title="X")])) == 3


@pytest.mark.parametrize(("first", "second", "expected"), [
    ("2025-01-01T00:00:00Z", "2025-01-01T00:00:00.500Z", "2025-01-01T00:00:00.500Z"),
    ("2025-01-01T00:00:00Z", "2025-01-01T00:00:00.500+00:00", "2025-01-01T00:00:00.500+00:00"),
    ("2025-01-01T00:00:00+00:00", "2025-01-01T00:00:00.500+00:00", "2025-01-01T00:00:00.500+00:00"),
    ("2025-01-01T00:00:00.001Z", "2025-01-01T00:00:00.999+00:00", "2025-01-01T00:00:00.999+00:00"),
])
def test_extracted_at_uses_utc_instant_and_keeps_winner_string(first, second, expected):
    for order in ((first, second), (second, first)):
        group = [timed(value, n=n, time_ms=10) for n, value in enumerate(order, 1)]
        (row, _), = merge_snapshots(group)
        assert row.extracted_at == expected


def test_extracted_at_tie_keeps_first_original_string():
    z = timed("2025-01-01T00:00:00.123Z", n=1)
    offset = timed("2025-01-01T00:00:00.123+00:00", n=2)
    (row, _), = merge_snapshots([z, offset])
    assert row.extracted_at == "2025-01-01T00:00:00.123Z"
    (row, _), = merge_snapshots([offset, z])
    assert row.extracted_at == "2025-01-01T00:00:00.123+00:00"


def test_empty_extracted_at_never_beats_valid_instant():
    blank = timed("", n=1)
    valid = timed("2025-01-01T00:00:00Z", n=2)
    for group in ([blank, valid], [valid, blank]):
        (row, _), = merge_snapshots(group)
        assert row.extracted_at == "2025-01-01T00:00:00Z"


def test_extracted_at_formats_do_not_change_engagement_ranking():
    older = timed("2025-01-01T00:00:00.500Z", n=1, time_ms=10, hits=9)
    newer = timed("2025-01-01T00:00:00Z", n=2, time_ms=20, hits=12)
    for group in ([older, newer], [newer, older]):
        (row, audit), = merge_snapshots(group)
        assert row.hits == 12
        assert row.extracted_at == "2025-01-01T00:00:00.500Z"
        assert audit["conflicts"] == ["hits"]
        assert audit["selected"]["hits"] == group.index(newer)
