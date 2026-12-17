"""合成网页、电子书和 CLI 端到端验证，不发出网络请求。"""
import csv
import json
import subprocess
import sys
from pathlib import Path
from zipfile import ZipFile

from ao3meta.pipeline import extract_file

SAMPLE = Path(__file__).parents[1] / "examples" / "synthetic.html"


def cli(*args):
    return subprocess.run([sys.executable, "-m", "ao3meta", *map(str, args)],
                          capture_output=True, timeout=15)


def make_epub(path):
    container = """<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
    <rootfiles><rootfile full-path="OEBPS/content.opf"
    media-type="application/oebps-package+xml"/></rootfiles></container>"""
    opf = """<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book">
    <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:title>星图 · Synthetic</dc:title><dc:language>zh</dc:language>
    <dc:identifier id="book">https://archiveofourown.org/works/987654321012</dc:identifier>
    </metadata><manifest>
    <item id="intro" href="preface.xhtml" media-type="application/xhtml+xml"/>
    <item id="body" href="chapter1.xhtml" media-type="application/xhtml+xml"/>
    </manifest><spine><itemref idref="intro"/><itemref idref="body"/></spine></package>"""
    with ZipFile(path, "w") as z:
        z.writestr("mimetype", "application/epub+zip")
        z.writestr("META-INF/container.xml", container)
        z.writestr("OEBPS/content.opf", opf)
        z.writestr("OEBPS/preface.xhtml", SAMPLE.read_bytes())
        z.writestr("OEBPS/chapter1.xhtml", "BODY_SENTINEL")


def test_real_modules_synthetic_epub(tmp_path):
    path = tmp_path / "book.epub"
    make_epub(path)
    for source in (path, SAMPLE):
        m = extract_file(source)
        assert m.work_id == "987654321012"
        assert m.authors == ["示例甲", "Sample β"]
        assert m.fandoms == ["测试宇宙", "Sample Galaxy"]
        assert m.words == 1234 and m.chapters_current == 2
        assert m.chapters_total is None and m.completed is False
        assert m.updated_date == "2025-01-05" and m.completed_date is None
        assert m.summary == "合成元数据示例，不对应真实作品。"
        assert "SENTINEL" not in str(m)


def test_download_preface_with_unknown_total_and_notes(tmp_path):
    """合成下载版前言，覆盖 R1 观察到的标签组合，不存储真实作品数据。"""
    path = tmp_path / "download.html"
    path.write_text("""
    <div id="preface"><h2 class="toc-heading">Preface</h2>
    <p class="message">Sample posted on <a href="https://archiveofourown.org/">AO3</a>
    at <a href="https://archiveofourown.org/works/345">source</a>.</p>
    <div class="meta"><dl class="tags">
      <dt>Fandoms:</dt><dd><a>A</a>, <a>B</a>, <a>C</a></dd>
      <dt>Additional Tags:</dt><dd><a>Red</a>, <a>Blue</a></dd>
      <dt>Stats:</dt><dd>Published: 2024-03-01
        Updated: 2024-04-01 Words: 12,001 Chapters: 3/?</dd>
    </dl><h1>Sample</h1><div class="byline">by <a>Writer</a></div>
    <p>Summary</p><blockquote class="userstuff"><p>A</p><p>B</p><p>C</p></blockquote>
    <p>Notes</p><blockquote class="userstuff"><p>Hits: 100</p></blockquote></div></div>
    <div id="chapters">BODY_SENTINEL</div>""", encoding="utf-8")
    row = extract_file(path)
    assert (row.work_id, row.title, row.authors) == ("345", "Sample", ["Writer"])
    assert row.fandoms == ["A", "B", "C"] and row.additional_tags == ["Red", "Blue"]
    assert row.published_date == "2024-03-01" and row.updated_date == "2024-04-01"
    assert row.words == 12001 and row.chapters_current == 3
    assert row.chapters_total is None and row.completed is False
    assert row.summary == "A B C" and row.hits is None


def test_partial_failure_and_duplicates(tmp_path):
    folder = tmp_path / "books"
    folder.mkdir()
    (folder / "ok.HTML").write_bytes(SAMPLE.read_bytes())
    make_epub(tmp_path / "also.epub")
    (folder / "broken.epub").write_bytes(b"not a zip")
    (folder / "bad.html").write_text("<html>not an AO3 work</html>")
    out = tmp_path / "nested" / "meta.json"
    result = cli(tmp_path, "-o", out)
    assert result.returncode == 1 and b"failed=2" in result.stderr
    assert b"duplicates=1" in result.stderr
    rows = json.loads(out.read_text("utf-8"))
    assert len(rows) == 1 and rows[0]["hits"] is None
    assert "SENTINEL" not in str(rows)
    assert cli(SAMPLE, "-o", out).returncode == 2
    assert cli(SAMPLE, "-o", out, "--force").returncode == 0


def test_csv_cli(tmp_path):
    path = tmp_path / "table.csv"
    assert cli(SAMPLE, "-o", path).returncode == 0
    with path.open(encoding="utf-8-sig", newline="") as f:
        record, = csv.DictReader(f)
    assert json.loads(record["additional_tags"]) == ["Map, Charts", "友谊"]
    assert record["words"] == "1234" and not record["hits"]


def test_empty_preserves_output(tmp_path):
    target = tmp_path / "old.csv"
    target.write_bytes(b"old")
    assert cli(tmp_path, "-o", target, "--force").returncode == 1
    assert target.read_bytes() == b"old"
    assert cli(SAMPLE, target, "-o", target, "--force").returncode == 2
    assert target.read_bytes() == b"old"
    assert cli("https://archiveofourown.org/works/1", "-o", tmp_path / "x.csv").returncode == 2
