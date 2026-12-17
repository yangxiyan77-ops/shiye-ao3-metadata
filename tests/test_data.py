"""P3 清洗与导出测试；全部使用合成样本。"""

import csv
import json
from datetime import date, datetime

import pytest

from ao3meta.cleaning import normalize
from ao3meta.export import FORMULA_ESCAPE, write_csv, write_json
from ao3meta.schema import COUNT_FIELDS, FIELDS, LIST_FIELDS, build

OUTPUT_KEYS = [name for name in FIELDS if name != "extracted_at"]


def sample_row():
    return {
        "work_id": "42",
        "source_url": "https://archiveofourown.org/works/42",
        "title": "Café Nights",
        "authors": ["Alice", "Bob"],
        "fandoms": ["Fandom, With Comma", "另一个同人"],
        "rating": "Teen And Up Audiences",
        "archive_warnings": ["No Archive Warnings Apply"],
        "categories": ["F/F"],
        "relationships": ["Alice/Bob"],
        "characters": ["Alice"],
        "additional_tags": ["Fluff, Hurt/Comfort", "Angst"],
        "language": "English",
        "published_date": "2020-01-02",
        "updated_date": "2020-02-03",
        "completed_date": None,
        "words": 1234,
        "chapters_current": 3,
        "chapters_total": 7,
        "completed": False,
        "series": ["Series B", "Series A"],
        "collections": ["Collection, One", "冬日 · Δ"],
        "summary": '第一行 line one, "quoted"\nline two',
        "kudos": 10,
        "hits": 20,
        "bookmarks": 3,
        "comments": 4,
        "extracted_at": "2024-01-01T00:00:00+00:00",
        "body": "正文不应导出",
        "notes": "也不应导出",
    }


# ---------- normalize ----------


def test_normalize_whitelist_and_missing():
    for raw in (None, {}):
        result = normalize(raw)
        assert list(result) == OUTPUT_KEYS
        assert all(result[name] is None for name in OUTPUT_KEYS)
        assert "body" not in result
        assert "extracted_at" not in result

    result = normalize({"title": "T", "body": "正文", "notes": "x", "extracted_at": "bad"})
    assert result["title"] == "T"
    assert list(result) == OUTPUT_KEYS
    assert set(result) == set(OUTPUT_KEYS)

    with pytest.raises(TypeError):
        normalize(["not", "a", "mapping"])


def test_normalize_identity_left_to_schema_build():
    raw = {
        "work_id": " 42 ",
        "source_url": " https://example.invalid/works/42?x=1 ",
        "title": "42",
    }
    result = normalize(raw)
    assert result["work_id"] == "42"
    # 非 AO3 URL 原样保留，是否有效由 schema.build 校验。
    assert result["source_url"] == "https://example.invalid/works/42?x=1"
    assert normalize({"work_id": 7})["work_id"] == "7"
    assert normalize({"work_id": True})["work_id"] is None

    # 不从标题或 URL 推断 ID。
    only_title = normalize({"title": "42"})
    assert only_title["work_id"] is None
    assert only_title["source_url"] is None
    only_url = normalize({"source_url": "https://archiveofourown.org/works/99"})
    assert only_url["work_id"] is None
    assert only_url["source_url"].endswith("/99")


def test_build_after_normalize():
    cleaned = normalize(
        {
            "work_id": "42",
            "title": " T ",
            "source_url": "https://elsewhere.invalid/works/1",
            "body": "drop",
        }
    )
    meta = build(cleaned)
    assert meta.work_id == "42"
    assert meta.source_url == "https://archiveofourown.org/works/42"
    assert meta.title == "T"
    assert meta.extracted_at.endswith("+00:00")
    assert "body" not in meta.to_dict()


def test_normalize_text_nfc_and_whitespace():
    result = normalize(
        {
            "title": "  Cafe\u0301\u00a0\t Nights \n",
            "rating": " Not Rated ",
            "language": " 简体中文 ",
            "summary": " line one\r\n\r\nline   two ",
        }
    )
    assert result["title"] == "Caf\u00e9 Nights"
    assert result["rating"] == "Not Rated"
    assert result["language"] == "简体中文"
    assert result["summary"] == "line one line two"
    assert normalize({"title": " \u00a0\n\t "})["title"] is None
    assert normalize({"title": 123})["title"] is None


def test_normalize_lists_stable_unique_and_commas():
    raw = {
        "authors": [" Cafe\u0301 ", "Caf\u00e9", "Bob"],
        "fandoms": ["Fandom, With Comma", " Fandom,  With  Comma ", "Other"],
        "archive_warnings": "No Archive Warnings Apply, Choose Not To Use Archive Warnings",
        "categories": ["F/F", "F/M", ""],
        "relationships": ["A/B", " A/B "],
        "characters": ["Alice", "Bob", "Alice"],
        "additional_tags": ["Fluff, Hurt/Comfort", "Angst"],
        "series": ["Series B", "Series A", "Series B"],
    }
    result = normalize(raw)
    assert result["authors"] == ["Café", "Bob"]
    assert result["fandoms"] == ["Fandom, With Comma", "Other"]
    # 字符串条目视为单个标签，不按逗号拆分。
    assert result["archive_warnings"] == ["No Archive Warnings Apply, Choose Not To Use Archive Warnings"]
    assert result["categories"] == ["F/F", "F/M"]
    assert result["relationships"] == ["A/B"]
    assert result["characters"] == ["Alice", "Bob"]
    assert result["additional_tags"] == ["Fluff, Hurt/Comfort", "Angst"]
    # 保留源顺序，不排序。
    assert result["series"] == ["Series B", "Series A"]

    assert normalize({"fandoms": []})["fandoms"] is None
    assert normalize({"authors": [" ", "\u00a0"]})["authors"] is None
    assert normalize({"series": None})["series"] is None
    assert normalize({"fandoms": 123})["fandoms"] is None


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (None, None),
        ("", None),
        ("0", 0),
        (0, 0),
        (7, 7),
        ("1234", 1234),
        ("1,234", 1234),
        ("12,345,678", 12345678),
        (" 2,000 ", 2000),
        (-1, None),
        ("-5", None),
        ("1,23", None),
        ("12,34,56", None),
        ("1.5", None),
        (1.5, None),
        ("abc", None),
        ("?", None),
        ("? ", None),
        (True, None),
        (False, None),
        ([], None),
    ],
)
def test_normalize_counts(value, expected):
    for field in COUNT_FIELDS:
        result = normalize({field: value})
        assert result[field] == expected
        assert result[field] is None or type(result[field]) is int


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("2024-02-29", "2024-02-29"),
        (" 2020-01-02 ", "2020-01-02"),
        (date(2021, 5, 6), "2021-05-06"),
        (datetime(2021, 5, 6, 12, 30), "2021-05-06"),
        ("2023-02-29", None),
        ("2024-13-01", None),
        ("2024-00-10", None),
        ("2024-1-1", None),
        ("2024-01-01T00:00:00", None),
        ("01/02/2024", None),
        (20240101, None),
        ("", None),
        (None, None),
    ],
)
def test_normalize_dates(value, expected):
    for field in ("published_date", "updated_date", "completed_date"):
        result = normalize({field: value})
        assert result[field] == expected


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ({"completed": True}, True),
        ({"completed": False}, False),
        ({"completed": True, "chapters_current": "3", "chapters_total": "7"}, True),
        ({"completed": False, "chapters_current": "3", "chapters_total": "3"}, False),
        ({"completed": False, "completed_date": "2020-01-01"}, False),
        ({"chapters_current": "3", "chapters_total": "3"}, True),
        ({"chapters_current": "1,000", "chapters_total": "1000"}, True),
        ({"chapters_current": 1, "chapters_total": 1}, True),
        ({"chapters_current": "3", "chapters_total": "7"}, False),
        ({"chapters_current": 0, "chapters_total": 5}, False),
        ({"chapters_current": "3", "chapters_total": "?"}, False),
        ({"chapters_current": "?", "chapters_total": "?"}, False),
        ({"chapters_current": "?", "chapters_total": "3"}, False),
        ({"chapters_current": "3"}, None),
        ({"chapters_total": "3"}, None),
        ({"chapters_current": "0", "chapters_total": "0"}, None),
        ({"chapters_current": "5", "chapters_total": "3"}, None),
        ({"chapters_current": "3", "chapters_total": "7", "completed_date": "2020-01-01"}, True),
        ({"chapters_current": "3", "chapters_total": "?", "completed_date": "2020-01-01"}, True),
        ({"chapters_total": "?", "completed_date": "2020-99-99"}, False),
        ({"completed": "?"}, False),
        ({"completed": "yes"}, None),
        ({}, None),
    ],
)
def test_normalize_completed_inference(raw, expected):
    assert normalize(raw)["completed"] is expected


def test_normalize_unknown_chapters_not_invented():
    result = normalize({"chapters_current": "3", "chapters_total": "?"})
    assert result["chapters_current"] == 3
    assert result["chapters_total"] is None
    assert result["completed"] is False


def test_normalize_idempotent():
    raw = {
        "work_id": 42,
        "title": " Cafe\u0301 ",
        "authors": ["A", "A ", "B"],
        "fandoms": ["X, Y"],
        "chapters_current": "3",
        "chapters_total": "?",
        "words": "1,234",
        "published_date": "2020-01-02",
        "summary": " a \n b ",
        "body": "ignored",
    }
    once = normalize(raw)
    assert list(once) == OUTPUT_KEYS
    assert normalize(once) == once


# ---------- export ----------


def test_write_json_roundtrip(tmp_path):
    path = tmp_path / "works.json"
    write_json([sample_row(), {"title": "Only title", "body": "omit"}], path)

    raw = path.read_bytes()
    assert not raw.startswith(b"\xef\xbb\xbf")
    text = raw.decode("utf-8")
    assert "Café" in text and "\\u00e9" not in text

    data = json.loads(text)
    assert len(data) == 2
    assert list(data[0]) == list(FIELDS)
    assert list(data[1]) == list(FIELDS)

    first = data[0]
    assert first["title"] == "Café Nights"
    assert first["authors"] == ["Alice", "Bob"]
    assert first["fandoms"] == ["Fandom, With Comma", "另一个同人"]
    assert first["series"] == ["Series B", "Series A"]
    assert first["completed"] is False
    assert first["completed_date"] is None
    assert first["words"] == 1234
    assert first["kudos"] == 10
    assert first["extracted_at"] == "2024-01-01T00:00:00+00:00"
    assert "body" not in first and "notes" not in first

    second = data[1]
    assert second["title"] == "Only title"
    assert all(second[name] is None for name in FIELDS if name != "title")


def test_write_json_empty(tmp_path):
    path = tmp_path / "empty.json"
    write_json([], path)
    assert json.loads(path.read_text(encoding="utf-8")) == []


def test_write_csv_roundtrip(tmp_path):
    path = tmp_path / "works.csv"
    source = sample_row()
    write_csv([source, {"title": "Only title", "body": "omit"}], path)

    raw = path.read_bytes()
    assert raw.startswith(b"\xef\xbb\xbf")
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        table = list(csv.reader(handle))

    assert table[0] == list(FIELDS)
    assert len(table) == 3
    header = table[0]

    row = dict(zip(header, table[1]))
    assert row["work_id"] == "42"
    assert row["title"] == "Café Nights"
    assert row["summary"] == source["summary"]
    assert row["words"] == "1234"
    assert row["completed"] == "False"
    assert row["completed_date"] == ""
    assert row["extracted_at"] == "2024-01-01T00:00:00+00:00"
    assert "body" not in row and "notes" not in row
    for field in LIST_FIELDS:
        assert json.loads(row[field]) == source[field]
    # 紧凑 JSON 数组，标签内逗号与中文保持可逆。
    assert row["fandoms"] == '["Fandom, With Comma","另一个同人"]'
    assert row["additional_tags"] == '["Fluff, Hurt/Comfort","Angst"]'

    second = dict(zip(header, table[2]))
    assert second["title"] == "Only title"
    assert all(second[name] == "" for name in FIELDS if name != "title")


def test_write_csv_empty_rows_keeps_header(tmp_path):
    path = tmp_path / "empty.csv"
    write_csv([], path)
    assert path.read_bytes().startswith(b"\xef\xbb\xbf")
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        table = list(csv.reader(handle))
    assert table == [list(FIELDS)]


@pytest.mark.parametrize("payload", ["=1+1", "+SUM(A1)", "-2+3", "@cmd", "\t=1", "\r=1"])
def test_write_csv_formula_guard(tmp_path, payload):
    row = {"title": payload, "authors": ["safe", payload], "summary": "plain"}
    path = tmp_path / "formula.csv"
    write_csv([row], path)
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle))
    assert rows[0]["title"] == FORMULA_ESCAPE + payload
    assert rows[0]["summary"] == "plain"
    # 列表整体以 [ 开头，单元格不转义，JSON 内部内容保持可逆。
    assert json.loads(rows[0]["authors"]) == ["safe", payload]


def test_write_csv_formula_guard_does_not_double_escape(tmp_path):
    row = {"title": "'=1+1", "rating": "Teen", "summary": "a=b", "language": "=abc"}
    path = tmp_path / "formula.csv"
    write_csv([row], path)
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle))
    assert rows[0]["title"] == "'=1+1"
    assert rows[0]["rating"] == "Teen"
    assert rows[0]["summary"] == "a=b"
    assert rows[0]["language"] == FORMULA_ESCAPE + "=abc"


def test_write_json_does_not_escape_formula_text(tmp_path):
    path = tmp_path / "formula.json"
    write_json([{"summary": "=1+1"}], path)
    data = json.loads(path.read_text(encoding="utf-8"))
    assert data[0]["summary"] == "=1+1"


def test_export_accepts_metadata_objects(tmp_path):
    meta = build({"work_id": "7", "title": "T", "body": "x"})
    json_path = tmp_path / "meta.json"
    csv_path = tmp_path / "meta.csv"
    write_json([meta], json_path)
    write_csv([meta], csv_path)

    data = json.loads(json_path.read_text(encoding="utf-8"))
    assert data[0]["work_id"] == "7"
    assert data[0]["extracted_at"] == meta.extracted_at
    assert "body" not in data[0]

    with csv_path.open("r", encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle))
    assert rows[0]["work_id"] == "7"
    assert rows[0]["title"] == "T"
    assert "body" not in rows[0]

    with pytest.raises(TypeError):
        write_json([object()], json_path)


def test_normalize_then_export_roundtrip(tmp_path):
    cleaned = normalize(
        {
            "work_id": "42",
            "title": " Cafe\u0301 ",
            "authors": ["A", "A ", "B, C"],
            "chapters_current": "3",
            "chapters_total": "?",
            "words": "1,234",
            "summary": " x ",
            "body": "omit",
        }
    )
    json_path = tmp_path / "clean.json"
    csv_path = tmp_path / "clean.csv"
    write_json([cleaned], json_path)
    write_csv([cleaned], csv_path)

    data = json.loads(json_path.read_text(encoding="utf-8"))
    assert list(data[0]) == list(FIELDS)
    assert data[0]["title"] == "Café"
    assert data[0]["authors"] == ["A", "B, C"]
    assert data[0]["words"] == 1234
    assert data[0]["chapters_total"] is None
    assert data[0]["completed"] is False
    assert data[0]["extracted_at"] is None
    assert "body" not in data[0]

    with csv_path.open("r", encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle))
    row = rows[0]
    assert row["title"] == "Café"
    assert json.loads(row["authors"]) == ["A", "B, C"]
    assert row["words"] == "1234"
    assert row["chapters_total"] == ""
    assert row["completed"] == "False"
    assert row["extracted_at"] == ""
    assert "body" not in row
