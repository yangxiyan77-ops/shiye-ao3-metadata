from ao3meta.quality import deduplicate, issues
from ao3meta.schema import build


def test_best_snapshot_and_unknown_ids():
    a = build({"work_id": "21", "title": "重复"})
    b = build({"source_url": "https://archiveofourown.org/works/21",
               "title": "重复", "authors": ["Ada"], "hits": 0})
    c = build({"title": "重复"})
    assert deduplicate([a, c, b, c]) == [b, c, c]


def test_bad_dates_and_chapters():
    row = build({"title": "例", "published_date": "2025-01-01",
                 "updated_date": "2024-12-31", "chapters_total": 3, "chapters_current": 4})
    assert {"date_before_publication", "chapters_exceed_total"} <= set(issues(row))
