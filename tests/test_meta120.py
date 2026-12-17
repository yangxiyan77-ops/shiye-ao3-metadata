"""跨来源和升级回归。输入仅为合成样本。"""
import csv
import json
import os
from pathlib import Path

import pytest

from ao3meta.pipeline import process
from ao3meta.product import run_bundle
from ao3meta.schema import FIELDS

SHARED = Path(__file__).parents[1] / "shared"
NAMES = ["A, B · 星", "Été — Лето"]


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def test_original_requirements_and_supplement(tmp_path):
    detail, = process([SHARED/"detail.html"]).rows
    assert detail.updated_date is None
    expected = {
        "work_id": "101", "title": "双星 • Δ", "authors": ["A", "乙"],
        "fandoms": ["宇宙", "Space"], "rating": "General Audiences",
        "archive_warnings": ["No Archive Warnings Apply"], "categories": ["Gen"],
        "characters": ["A", "B"], "relationships": ["A & B"],
        "additional_tags": ["A, B", "星"], "language": "中文",
        "published_date": "2025-01-01", "completed_date": "2025-03-05",
        "chapters_current": 3, "chapters_total": 3, "completed": True,
        "words": 1500, "series": ["Orbit"], "collections": NAMES,
    }
    assert {k: getattr(detail, k) for k in expected} == expected
    folder = run_bundle([SHARED/"list.html", SHARED/"detail.html"], tmp_path)
    row, = read(folder/"library.json")
    assert list(row) == list(FIELDS)
    assert row["collections"] == NAMES and row["updated_date"] == "2025-03-01"
    audit, = read(folder/"library.sources.json")["records"]
    for key in ("collections", "published_date", "completed_date"):
        assert audit["sources"][audit["selected"][key]]["kind"] == "detail"
    assert audit["selected"]["updated_date"] == 0
    report = read(folder/"extraction_report.json")
    assert report["coverage"]["collections"] == {"present": 1, "missing": 0, "rate": 1}
    assert report["duplicates"] == 1 and report["failed"] == 0
    with (folder/"library.csv").open(encoding="utf-8-sig", newline="") as f:
        exported, = csv.DictReader(f)
    assert json.loads(exported["collections"]) == NAMES
    restored = run_bundle([folder/"exchange.json"], tmp_path)
    assert read(restored/"library.json") == [row]


@pytest.mark.parametrize(("offset_ns", "expected_hits"), [(900_000, 13), (1_000_000, 0)])
def test_exchange_preserves_millisecond_ranking(tmp_path, offset_ns, expected_hits):
    # 同毫秒详情优先。跨毫秒时，新的列表页可以把点击数更新为零。
    detail = tmp_path / "detail.html"
    listing = tmp_path / "list.html"
    base = 1_700_000_000_000_000_000
    for path, offset in [(detail, 100_000), (listing, offset_ns)]:
        path.write_bytes((SHARED / path.name).read_bytes())
        os.utime(path, ns=(base, base + offset))
    original = run_bundle([listing, detail], tmp_path)
    row, = read(original / "library.json")
    restored = run_bundle([original / "exchange.json"], tmp_path)
    assert read(restored / "library.json") == [row]
    assert row["hits"] == expected_hits
    audit, = read(original / "library.sources.json")["records"]
    assert audit["sources"][0]["mtime_ns"] == listing.stat().st_mtime_ns


def test_named_links_and_hidden_collection_metadata():
    from ao3meta.html_parser import parse_html
    html = (SHARED/"detail.html").read_text(encoding="utf8")
    html = html.replace('href="/collections/Alpha"', '').replace(
        '/collections/Beta', '/collections/Beta/works').replace('Été — Лето', 'Collection: Δ')
    assert parse_html(html.encode())["collections"] == [NAMES[0], "Collection: Δ"]
    hidden = html.replace('class="collections"', 'class="collections" hidden')
    assert not parse_html(hidden.encode()).get("collections")


def test_single_chapter_without_completed_label():
    from ao3meta.html_parser import parse_html
    html = (SHARED/"detail.html").read_text(encoding="utf8")
    html = html.replace("Completed:", "Updated:").replace("3/3", "1/1")
    row = parse_html(html.encode())
    assert row["completed"] is True and row.get("completed_date") is None
    assert row["updated_date"] == "2025-03-05" and row["published_date"] == "2025-01-01"


@pytest.mark.parametrize("legacy", ["array", "1.0"])
def test_legacy_upgrade_preserves_original(tmp_path, legacy):
    item = read(SHARED/"example.json")["snapshots"][0]
    del item["record"]["collections"]
    payload = [item["record"]] if legacy == "array" else {"schema_version":legacy,"snapshots":[item]}
    old = tmp_path/"legacy.json"
    old.write_text(json.dumps(payload), encoding="utf8")
    migrated = run_bundle([old], tmp_path)
    assert read(old) == payload
    row, = read(migrated/"library.json")
    assert row == {**item["record"], "collections":None}
    assert read(migrated/"exchange.json")["schema_version"] == "1.1"
    combined = run_bundle([old, SHARED/"detail.html", old], tmp_path)
    merged, = read(combined/"library.json")
    assert merged["collections"] == NAMES and merged["completed"] is True


@pytest.mark.parametrize("value", ["not a list", [42], [], [""], ["ok", " "]])
def test_invalid_collections_do_not_poison_valid_snapshot(tmp_path, value):
    doc = read(SHARED/"example.json")
    item = doc["snapshots"][0]
    doc["snapshots"].append({**item, "record":{**item["record"], "collections":value}})
    path = tmp_path/"bad.json"
    path.write_text(json.dumps(doc), encoding="utf8")
    report = read(run_bundle([path], tmp_path)/"extraction_report.json")
    assert report["failed"] == report["records"] == 1
