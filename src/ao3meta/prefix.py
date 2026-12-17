"""只把元数据前缀交给解析器，遇到章节容器即截断。"""

import re
from typing import BinaryIO

LIMIT = 2 * 1024 * 1024
CHAPTERS = re.compile(
    rb"""<(?:div|section|article)\b[^>]{0,1024}?\bid\s*=\s*["']?(?:chapters|chapter-\d+)\b""",
    re.I,
)


def read_prefix(stream: BinaryIO) -> bytes:
    data = bytearray()
    while len(data) <= LIMIT:
        chunk = stream.read(8192)
        if not chunk:
            return bytes(data)
        start = max(0, len(data) - 1200)
        data.extend(chunk)
        marker = CHAPTERS.search(data, start)
        if marker:
            return bytes(data[:marker.start()])
    raise ValueError("metadata prefix too large")
