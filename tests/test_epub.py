import shutil
import uuid
import zipfile
from pathlib import Path

import pytest

from ao3meta.epub_parser import (
    MAX_OPF_BYTES,
    MAX_PREFACE_BYTES,
    EpubError,
    parse_epub,
)
from ao3meta.pipeline import extract_file
from ao3meta.schema import FIELDS

CONTAINER = b"""<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>"""
CONTAINER_PATH = "META-INF/container.xml"
OPF_PATH = "OEBPS/content.opf"
XHTML = "application/xhtml+xml"


@pytest.fixture
def epub_dir():
    # 在仓库目录内建临时文件，避免受限环境无法访问系统临时目录。
    path = Path.cwd() / f".epub-test-{uuid.uuid4().hex[:8]}"
    path.mkdir()
    try:
        yield path
    finally:
        shutil.rmtree(path, ignore_errors=True)


def make_epub(epub_dir, files, name="book.epub"):
    path = epub_dir / name
    with zipfile.ZipFile(path, "w") as zf:
        for filename, data in files.items():
            zf.writestr(filename, data)
    return path


def make_opf(metadata, manifest="", spine="", guide=""):
    guide_xml = f"<guide>{guide}</guide>" if guide else ""
    return f"""<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf"
         xmlns:opf="http://www.idpf.org/2007/opf" version="3.0">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">{metadata}</metadata>
  <manifest>{manifest}</manifest>
  <spine>{spine}</spine>
  {guide_xml}
</package>""".encode("utf-8")


def manifest_item(item_id, href, media=XHTML):
    return f'<item id="{item_id}" href="{href}" media-type="{media}"/>'


def test_unscoped_number_is_not_ao3_evidence(epub_dir):
    book = make_opf("<dc:identifier>123</dc:identifier><dc:title>Other</dc:title>")
    with pytest.raises(EpubError, match="no AO3"):
        parse_epub(make_epub(epub_dir, {CONTAINER_PATH: CONTAINER, OPF_PATH: book}))


def test_modification_is_not_publication(epub_dir):
    book = make_opf('<dc:identifier opf:scheme="AO3">234</dc:identifier>'
                    '<dc:date opf:event="modification">2025-02-01</dc:date>')
    row = parse_epub(make_epub(epub_dir, {CONTAINER_PATH: CONTAINER, OPF_PATH: book}))
    assert row["work_id"] == "234" and not row.get("published_date")


@pytest.mark.parametrize(("stamp", "expected"), [
    ("2024-02-29T08:30:00Z", "2024-02-29"),
    ("2024-03-01T00:15:00.125+08:00", "2024-03-01"),
    ("2024-02-29T23:55-0500", "2024-02-29"),
    ("2024-02-29T08:30:00", "2024-02-29"),
    ("2024-02-29 08:30:00Z", "2024-02-29"),
    ("2024-02-29", "2024-02-29"),
    ("2023-02-29T08:30:00Z", None),
    ("2024-02-29T25:00:00Z", None),
    ("2024-02-29T12:00+05:75", None),
    ("2024-02-29T12:00Zjunk", None),
    ("2024-02", None),
])
def test_opf_publication_calendar_day(epub_dir, stamp, expected):
    book = make_opf(
        '<dc:identifier opf:scheme="AO3">234</dc:identifier>'
        '<dc:date opf:event="modification">2025-01-02T12:00:00Z</dc:date>'
        f'<dc:date opf:event="publication">{stamp}</dc:date>'
    )
    record = extract_file(make_epub(epub_dir, {CONTAINER_PATH: CONTAINER, OPF_PATH: book}))
    assert record.published_date == expected
    assert record.updated_date is None


def test_opf_first_valid_date_without_event(epub_dir):
    book = make_opf(
        '<dc:identifier opf:scheme="AO3">234</dc:identifier>'
        '<dc:date>bad</dc:date><dc:date>2024-02-29T01:00Z</dc:date>'
    )
    path = make_epub(epub_dir, {CONTAINER_PATH: CONTAINER, OPF_PATH: book})
    assert extract_file(path).published_date == "2024-02-29"


def test_opf_event_surrounding_whitespace(epub_dir):
    book = make_opf(
        '<dc:identifier opf:scheme="AO3">234</dc:identifier>'
        '<dc:date opf:event=" Publication ">2024-02-29T08:30Z</dc:date>'
    )
    path = make_epub(epub_dir, {CONTAINER_PATH: CONTAINER, OPF_PATH: book})
    assert extract_file(path).published_date == "2024-02-29"


def test_combines_preface_with_dc_fallback_and_ignores_chapter(epub_dir):
    metadata = """
      <dc:title>OPF Title</dc:title>
      <dc:creator>DC Author One</dc:creator>
      <dc:creator>DC Author Two</dc:creator>
      <dc:language>en</dc:language>
      <dc:identifier>https://archiveofourown.org/works/12345</dc:identifier>
      <dc:description>OPF summary</dc:description>
      <dc:date>2023-05-06</dc:date>
    """
    manifest = "".join(
        [
            manifest_item("titlepage", "title_page.xhtml"),
            manifest_item("preface", "preface.xhtml"),
            manifest_item("ch1", "chapter1.xhtml"),
        ]
    )
    spine = (
        '<itemref idref="titlepage"/><itemref idref="preface"/>'
        '<itemref idref="ch1"/>'
    )
    files = {
        CONTAINER_PATH: CONTAINER,
        OPF_PATH: make_opf(metadata, manifest, spine),
        "OEBPS/title_page.xhtml": b"<html><body><h1>TITLE PAGE MARKER</h1></body></html>",
        "OEBPS/preface.xhtml": (
            b"<html><body><div id='preface'>PREFACE MARKER</div>"
            b"<div class='chapter'>CHAPTER INSIDE PREFACE BODY</div></body></html>"
        ),
        "OEBPS/chapter1.xhtml": b"<html><body><p>CHAPTER ONE BODY NEVER READ</p></body></html>",
    }
    calls = []

    def fake_parser(data):
        calls.append(data)
        if b"PREFACE MARKER" in data:
            return {
                "title": "Preface Title",
                "fandoms": ["Fandom A"],
                "rating": "Teen And Up Audiences",
                "summary": "Preface summary",
                "words": "1234",
                "chapters_current": "2",
                "chapters_total": "?",
                "completed": False,
                "series": ["Series One"],
                "kudos": "17",
                "body": "must not leak",
                "extracted_at": "must not leak",
            }
        if b"TITLE PAGE MARKER" in data:
            return {"authors": ["Title Page Author"]}
        raise AssertionError("unexpected prefatory content")

    result = parse_epub(make_epub(epub_dir, files), parse_html=fake_parser)

    assert result["title"] == "Preface Title"
    assert result["authors"] == ["Title Page Author"]
    assert result["language"] == "en"
    assert result["published_date"] == "2023-05-06"
    assert result["summary"] == "Preface summary"
    assert result["fandoms"] == ["Fandom A"]
    assert result["series"] == ["Series One"]
    assert result["words"] == "1234" and result["completed"] is False
    assert result["work_id"] == "12345"
    assert result["source_url"] == "https://archiveofourown.org/works/12345"
    assert "body" not in result and "extracted_at" not in result
    assert set(result) <= set(FIELDS)
    assert len(calls) == 2
    assert all(b"CHAPTER INSIDE PREFACE BODY" not in data for data in calls)
    assert all(b"CHAPTER ONE BODY NEVER READ" not in data for data in calls)


def test_dc_only_fallback_when_preface_parser_rejects(epub_dir):
    metadata = """
      <dc:title>DC Title</dc:title>
      <dc:creator>DC Author</dc:creator>
      <dc:language>fr</dc:language>
      <dc:identifier>https://archiveofourown.org/works/9988?view_adult=true</dc:identifier>
      <dc:description>DC summary</dc:description>
      <dc:date>2020-02-03</dc:date>
    """
    manifest = "".join(
        [
            manifest_item("titlepage", "title_page.xhtml"),
            manifest_item("preface", "preface.xhtml"),
            manifest_item("ch1", "chapter1.xhtml"),
        ]
    )
    spine = '<itemref idref="ch1"/>'
    files = {
        CONTAINER_PATH: CONTAINER,
        OPF_PATH: make_opf(metadata, manifest, spine),
        "OEBPS/title_page.xhtml": b"<html><body>TITLE PAGE</body></html>",
        "OEBPS/preface.xhtml": b"<html><body>PREFACE</body></html>",
        "OEBPS/chapter1.xhtml": b"<html><body>CHAPTER BODY</body></html>",
    }

    def rejecting_parser(data):
        raise ValueError("not ao3 preface")

    result = parse_epub(make_epub(epub_dir, files), parse_html=rejecting_parser)

    assert result == {
        "work_id": "9988",
        "source_url": "https://archiveofourown.org/works/9988",
        "title": "DC Title",
        "authors": ["DC Author"],
        "language": "fr",
        "published_date": "2020-02-03",
        "summary": "DC summary",
    }


def test_calibre_first_spine_preface_anchor_reads_bounded_prefix(epub_dir):
    manifest = "".join(
        [
            manifest_item("part0", "text/index_split_000.html"),
            manifest_item("ch1", "text/chapter1.xhtml"),
        ]
    )
    spine = '<itemref idref="part0"/><itemref idref="ch1"/>'
    files = {
        CONTAINER_PATH: CONTAINER,
        OPF_PATH: make_opf("<dc:title>DC Title</dc:title>", manifest, spine),
        "OEBPS/text/index_split_000.html": (
            b"<html><body><div id='preface'>CALIBRE PREFACE MARKER</div>"
            + b"x" * (MAX_PREFACE_BYTES + 1024)
        ),
        "OEBPS/text/chapter1.xhtml": b"<html><body>CHAPTER BODY</body></html>",
    }
    calls = []

    def fake_parser(data):
        calls.append(data)
        assert b"CALIBRE PREFACE MARKER" in data
        return {
            "title": "Calibre Preface Title",
            "fandoms": ["Calibre Fandom"],
            "work_id": "777",
        }

    result = parse_epub(make_epub(epub_dir, files), parse_html=fake_parser)

    assert result["title"] == "Calibre Preface Title"
    assert result["fandoms"] == ["Calibre Fandom"]
    assert result["work_id"] == "777"
    assert result["source_url"] == "https://archiveofourown.org/works/777"
    assert len(calls) == 1
    assert len(calls[0]) == MAX_PREFACE_BYTES
    assert b"CHAPTER BODY" not in calls[0]


def test_calibre_first_spine_strips_chapter_body(epub_dir):
    manifest = manifest_item("part0", "text/index_split_000.html")
    spine = '<itemref idref="part0"/>'
    files = {
        CONTAINER_PATH: CONTAINER,
        OPF_PATH: make_opf("", manifest, spine),
        "OEBPS/text/index_split_000.html": (
            b"<html><body><div id='preface'>PREFACE MARK</div>"
            b"<div class='chapter'>CHAPTER_BODY_LEAK</div></body></html>"
        ),
    }
    calls = []

    def fake_parser(data):
        calls.append(data)
        assert b"CHAPTER_BODY_LEAK" not in data
        return {"title": "T", "fandoms": ["F"]}

    result = parse_epub(make_epub(epub_dir, files), parse_html=fake_parser)

    assert result["title"] == "T" and result["fandoms"] == ["F"]
    assert len(calls) == 1
    assert b"PREFACE MARK" in calls[0]


def test_manifest_preface_fragment_and_guide_reference(epub_dir):
    manifest = "".join(
        [
            manifest_item("front", "text/frontmatter.xhtml#preface"),
            manifest_item("ch1", "text/chapter1.xhtml"),
        ]
    )
    spine = '<itemref idref="ch1"/>'
    guide = '<reference type="preface" href="text/guide-preface.xhtml"/>'
    files = {
        CONTAINER_PATH: CONTAINER,
        OPF_PATH: make_opf("", manifest, spine, guide),
        "OEBPS/text/frontmatter.xhtml": (
            b"<html><body><div id='preface'>FRAGMENT PREFACE</div>"
            b"<div class='chapter'>FRAGMENT CHAPTER LEAK</div></body></html>"
        ),
        "OEBPS/text/guide-preface.xhtml": b"<html><body>GUIDE PREFACE</body></html>",
        "OEBPS/text/chapter1.xhtml": b"<html><body>CHAPTER ONLY</body></html>",
    }
    seen = []

    def fake_parser(data):
        seen.append(data)
        if b"FRAGMENT PREFACE" in data:
            assert b"FRAGMENT CHAPTER LEAK" not in data
            return {"title": "Fragment Title", "fandoms": ["F"]}
        if b"GUIDE PREFACE" in data:
            return {"language": "ja"}
        raise AssertionError("unexpected prefatory content")

    result = parse_epub(make_epub(epub_dir, files), parse_html=fake_parser)

    assert result["title"] == "Fragment Title"
    assert result["fandoms"] == ["F"]
    assert result["language"] == "ja"
    assert len(seen) == 2


def test_rejects_non_ao3_epub_without_evidence(epub_dir):
    metadata = """
      <dc:title>Moby Dick</dc:title>
      <dc:creator>Herman Melville</dc:creator>
      <dc:language>en</dc:language>
      <dc:identifier>urn:uuid:00000000-0000-0000-0000-000000000000</dc:identifier>
    """
    manifest = manifest_item("ch1", "chapter1.xhtml")
    spine = '<itemref idref="ch1"/>'
    files = {
        CONTAINER_PATH: CONTAINER,
        OPF_PATH: make_opf(metadata, manifest, spine),
        "OEBPS/chapter1.xhtml": b"<html><body><p>Call me Ishmael.</p></body></html>",
    }

    def should_not_run(data):
        raise AssertionError("chapter must not be parsed")

    with pytest.raises(EpubError) as excinfo:
        parse_epub(make_epub(epub_dir, files), parse_html=should_not_run)
    assert isinstance(excinfo.value, ValueError)


def test_rejects_malformed_zip(epub_dir):
    path = epub_dir / "broken.epub"
    path.write_bytes(b"this is not a zip archive")
    with pytest.raises(EpubError) as excinfo:
        parse_epub(path)
    assert isinstance(excinfo.value, ValueError)


def test_rejects_traversal_entry(epub_dir):
    files = {
        CONTAINER_PATH: CONTAINER,
        OPF_PATH: make_opf("<dc:identifier>123</dc:identifier>"),
        "../escape.txt": b"evil",
    }
    with pytest.raises(EpubError, match="traversal"):
        parse_epub(make_epub(epub_dir, files))


def test_rejects_manifest_href_traversal(epub_dir):
    manifest = manifest_item("preface", "../outside.xhtml")
    files = {
        CONTAINER_PATH: CONTAINER,
        OPF_PATH: make_opf("<dc:identifier>123</dc:identifier>", manifest),
        "OEBPS/outside.xhtml": b"<html><body>x</body></html>",
    }
    with pytest.raises(EpubError):
        parse_epub(make_epub(epub_dir, files), parse_html=lambda data: {})


def test_rejects_rootfile_traversal(epub_dir):
    container = CONTAINER.replace(b"OEBPS/content.opf", b"../content.opf")
    files = {
        CONTAINER_PATH: container,
        "content.opf": make_opf("<dc:identifier>123</dc:identifier>"),
    }
    with pytest.raises(EpubError):
        parse_epub(make_epub(epub_dir, files))


def test_rejects_overly_large_metadata(epub_dir):
    huge_title = "A" * (MAX_OPF_BYTES + 128)
    files = {
        CONTAINER_PATH: CONTAINER,
        OPF_PATH: make_opf(f"<dc:title>{huge_title}</dc:title>"),
    }
    with pytest.raises(EpubError, match="overly large"):
        parse_epub(make_epub(epub_dir, files))


def test_rejects_overly_large_preface_metadata(epub_dir):
    manifest = manifest_item("preface", "preface.xhtml")
    files = {
        CONTAINER_PATH: CONTAINER,
        OPF_PATH: make_opf(
            "<dc:identifier>https://archiveofourown.org/works/5</dc:identifier>", manifest
        ),
        "OEBPS/preface.xhtml": b"<html><body>" + b"y" * (MAX_PREFACE_BYTES + 16),
    }
    with pytest.raises(EpubError, match="overly large"):
        parse_epub(make_epub(epub_dir, files), parse_html=lambda data: {"title": "T"})


def test_rejects_entity_expansion_and_malformed_opf(epub_dir):
    entity_opf = b"""<?xml version="1.0"?>
<!DOCTYPE package [<!ENTITY x "boom">]>
<package xmlns="http://www.idpf.org/2007/opf">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>&x;</dc:title></metadata>
</package>"""
    files = {CONTAINER_PATH: CONTAINER, OPF_PATH: entity_opf}
    with pytest.raises(EpubError):
        parse_epub(make_epub(epub_dir, files))

    broken = {CONTAINER_PATH: CONTAINER, OPF_PATH: b"<package><metadata>"}
    with pytest.raises(EpubError):
        parse_epub(make_epub(epub_dir, broken, name="broken.epub"))


def test_rejects_conflicting_work_identifiers(epub_dir):
    metadata = "<dc:identifier>https://archiveofourown.org/works/111</dc:identifier>"
    manifest = manifest_item("preface", "preface.xhtml")
    files = {
        CONTAINER_PATH: CONTAINER,
        OPF_PATH: make_opf(metadata, manifest),
        "OEBPS/preface.xhtml": b"<html><body>PREFACE</body></html>",
    }
    with pytest.raises(EpubError, match="conflicting"):
        parse_epub(
            make_epub(epub_dir, files),
            parse_html=lambda data: {"work_id": "222", "title": "T"},
        )
