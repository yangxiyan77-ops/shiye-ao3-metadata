import csv
import json
from pathlib import Path
from zipfile import ZipFile

import pytest

from ao3meta.cli import main
from ao3meta.product import run_bundle
from ao3meta.schema import FIELDS, LIST_FIELDS

SHARED = Path(__file__).parents[1] / "shared"
SYNTHETIC = Path(__file__).parents[1] / "examples" / "synthetic.html"


def read(p):
    return json.loads(p.read_text(encoding="utf8"))


def make_epub(path, work_id, title, authors, language, published, summary):
    container = """<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
    <rootfiles><rootfile full-path="OEBPS/content.opf"
    media-type="application/oebps-package+xml"/></rootfiles></container>"""
    creators = "".join(f"<dc:creator>{name}</dc:creator>" for name in authors)
    opf = f"""<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book">
    <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>{title}</dc:title><dc:language>{language}</dc:language>
    <dc:identifier id="book">https://archiveofourown.org/works/{work_id}</dc:identifier>
    {creators}<dc:date>{published}</dc:date>
    <dc:description>{summary}</dc:description>
    </metadata><manifest/><spine/></package>"""
    with ZipFile(path, "w") as z:
        z.writestr("mimetype", "application/epub+zip")
        z.writestr("META-INF/container.xml", container)
        z.writestr("OEBPS/content.opf", opf)
    return path


def blank_record(work_id, **values):
    record = {field: None for field in FIELDS}
    record.update(
        work_id=str(work_id),
        source_url=f"https://archiveofourown.org/works/{work_id}",
        extracted_at="2025-03-04T05:06:06Z",
    )
    record.update(values)
    return record


def csv_table(path):
    raw = path.read_bytes()
    assert raw.startswith(b"\xef\xbb\xbf")
    with path.open(encoding="utf-8-sig", newline="") as stream:
        reader = csv.DictReader(stream)
        assert reader.fieldnames == list(FIELDS)
        return list(reader)


def csv_decoded(row):
    result = {}
    for field in FIELDS:
        cell = row[field]
        if cell == "":
            result[field] = None
        elif field in LIST_FIELDS:
            result[field] = json.loads(cell)
        else:
            result[field] = cell
    return result


def test_shared_contract():
    from ao3meta.pipeline import process
    row, = process([SHARED/"list.html"]).rows
    expected = read(SHARED/"example.json")["snapshots"][0]["record"]
    assert row.to_dict() == {**expected, "extracted_at": row.extracted_at}


def test_single_pass_and_no_overwrite(tmp_path):
    root = tmp_path/"中文 路径"
    a, b = [run_bundle([SHARED/"list.html"], root) for _ in range(2)]
    assert a != b
    record, = read(a/"library.json")
    with (a/"library.csv").open(encoding="utf-8-sig", newline="") as f:
        row, = csv.DictReader(f)
    assert record["extracted_at"] == row["extracted_at"]
    assert json.loads(row["authors"]) == record["authors"]
    report = read(a/"extraction_report.json")
    assert report["coverage"]["hits"]["rate"] == 1
    assert report["coverage"]["kudos"]["rate"] == 0
    assert report["valid_inputs"] == report["records"] == 1
    c = run_bundle([a/"exchange.json", b/"exchange.json"], root)
    assert read(c/"extraction_report.json")["duplicates"] == 1
    assert read(c/"library.json")[0]["hits"] == 0


@pytest.mark.parametrize("field,value", [
    ("work_id", 101), ("source_url", "https://example.invalid"), ("title", []),
    ("words", True), ("comments", -1), ("extracted_at", "bad"),
    ("updated_date", "2024-14-25"), ("authors", "A"), ("body", "forbidden"),
])
def test_invalid_snapshot_isolated(tmp_path, field, value):
    data = read(SHARED/"example.json")
    item = data["snapshots"][0]
    data["snapshots"].append({**item, "record": {**item["record"], field: value}})
    bad = tmp_path/"bad.json"
    bad.write_text(json.dumps(data), encoding="utf8")
    folder = run_bundle([bad], tmp_path)
    report = read(folder/"extraction_report.json")
    assert report["failed"] == report["records"] == 1
    assert len(read(folder/"exchange.json")["snapshots"]) == 1


def test_bad_version_and_missing_input(tmp_path):
    wrong = tmp_path/"unknown.json"
    wrong.write_text('{"schema_version":"9","snapshots":[]}', encoding="utf8")
    assert main([str(wrong),str(tmp_path/"missing"),"--bundle",str(tmp_path/"out")]) == 1
    report = read(next((tmp_path/"out").glob("*/extraction_report.json")))
    assert report["scanned_files"] == report["failed"] == 2
    assert not report["records"] and report["errors"]


def test_mixed_html_epub_plugin_bundle_csv_and_roundtrip(tmp_path):
    html = SYNTHETIC
    same = make_epub(tmp_path / "same.epub", "987654321012", "EPUB 标题",
                     ["EPUB 作者"], "fr", "2024-12-31", "EPUB 摘要")
    other = make_epub(tmp_path / "other.epub", "222222", "另一部 EPUB",
                      ["Other"], "ja", "2023-02-03", "另一份摘要")
    plugin = tmp_path / "plugin-backup.json"
    plugin.write_text(json.dumps({
        "schema_version": "1.0",
        "snapshots": [
            {
                "kind": "detail",
                "captured_at": "2025-03-04T05:06:07.123Z",
                "record": blank_record(
                    "987654321012", title="插件标题", kudos=12, hits=3450,
                    bookmarks=6, comments=7,
                ),
            },
            {
                "kind": "fandom",
                "captured_at": "2025-03-04T05:06:08Z",
                "record": blank_record(
                    "333333", title="插件列表作品", authors=["Plugin Author"],
                    updated_date="2025-03-03",
                ),
            },
        ],
    }, ensure_ascii=False), encoding="utf8")
    root = tmp_path / "out"
    folder = run_bundle([html, same, other, plugin], root)
    report = read(folder / "extraction_report.json")
    assert report["failed"] == 0
    assert report["records"] == 3
    assert report["raw_records"] == 5
    assert report["duplicates"] == 2
    assert report["valid_inputs"] == 4
    assert report["sources"] == {"download": 1, "epub": 2, "detail": 1, "fandom": 1}
    rows = {row["work_id"]: row for row in read(folder / "library.json")}
    assert list(rows) == ["987654321012", "222222", "333333"]
    merged = rows["987654321012"]
    assert merged["title"] == "星图 · Synthetic"
    assert merged["authors"] == ["示例甲", "Sample β"]
    assert merged["summary"] == "合成元数据示例，不对应真实作品。"
    assert merged["language"] == "中文"
    assert merged["published_date"] == "2025-01-02"
    assert merged["updated_date"] == "2025-01-05"
    assert merged["words"] == 1234 and merged["chapters_current"] == 2
    assert merged["chapters_total"] is None and merged["completed"] is False
    assert (merged["kudos"], merged["hits"], merged["bookmarks"], merged["comments"]) == (12, 3450, 6, 7)
    assert rows["222222"]["title"] == "另一部 EPUB"
    assert rows["222222"]["authors"] == ["Other"]
    assert rows["222222"]["language"] == "ja"
    assert rows["222222"]["published_date"] == "2023-02-03"
    assert rows["333333"]["title"] == "插件列表作品"
    assert rows["333333"]["authors"] == ["Plugin Author"]
    assert rows["333333"]["updated_date"] == "2025-03-03"

    provenance = read(folder / "library.sources.json")
    shared = provenance["records"][0]
    kinds = [source["kind"] for source in shared["sources"]]
    assert kinds == ["download", "epub", "detail"]
    assert shared["selected"]["title"] == 0
    assert kinds[shared["selected"]["kudos"]] == "detail"
    assert {"title", "authors", "published_date", "summary", "language"} <= set(shared["conflicts"])
    conflicts = {item["work_id"]: item["fields"] for item in report["conflicts"]}
    assert "summary" in conflicts["987654321012"]

    exchange = read(folder / "exchange.json")
    assert exchange["schema_version"] == "1.1"
    assert len(exchange["snapshots"]) == 5
    captured = {item["kind"]: item["captured_at"] for item in exchange["snapshots"]
                if item["record"]["work_id"] == "987654321012"}
    assert captured["detail"] == "2025-03-04T05:06:07.123+00:00"

    table = csv_table(folder / "library.csv")
    library = read(folder / "library.json")
    assert len(table) == len(library) == 3
    for record, row in zip(library, table):
        decoded = csv_decoded(row)
        for field in FIELDS:
            expected = record[field]
            if field not in LIST_FIELDS and expected is not None:
                expected = str(expected)
            assert decoded[field] == expected, (record["work_id"], field)
    assert table[0]["completed"] == "False"
    assert table[0]["chapters_total"] == ""
    assert json.loads(table[0]["fandoms"]) == ["测试宇宙", "Sample Galaxy"]

    restored = run_bundle([folder / "exchange.json"], root)
    restored_report = read(restored / "extraction_report.json")
    assert restored_report["records"] == 3
    assert restored_report["duplicates"] == 2
    assert restored_report["failed"] == 0
    restored_rows = {row["work_id"]: row for row in read(restored / "library.json")}
    for work_id, record in rows.items():
        for field in FIELDS:
            assert restored_rows[work_id][field] == record[field], (work_id, field)
