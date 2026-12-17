from io import BytesIO

import pytest

from ao3meta.prefix import read_prefix, LIMIT


def test_cut_across_chunks():
    header = b" " * 8188
    stream = BytesIO(header + b'<div id="chapters">BODY' + b'x' * LIMIT)
    assert read_prefix(stream) == header
    assert stream.tell() < 20000


def test_bound():
    with pytest.raises(ValueError):
        read_prefix(BytesIO(b'x' * (LIMIT + 10)))
