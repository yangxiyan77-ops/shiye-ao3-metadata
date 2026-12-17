import pytest

from ao3meta.schema import FIELDS, LIST_FIELDS, COUNT_FIELDS, build


def test_contract():
    m = build({"source_url": "https://archiveofourown.org/works/42?x=1", "body": "omit"})
    assert m.work_id == "42" and m.source_url.endswith("/42")
    assert m.extracted_at.endswith("+00:00") and m.updated_date is None
    assert len(FIELDS) == 27 and len(LIST_FIELDS) == 9 and len(COUNT_FIELDS) == 7
    assert "body" not in m.to_dict()


def test_identity():
    assert build({"title": "A", "source_url": "https://elsewhere.invalid/works/1"}).work_id is None
    with pytest.raises(ValueError):
        build({"work_id": "42"}, requested_id="43")
