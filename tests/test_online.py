"""只使用内存 HTTP 响应，测试不能访问真实主机。"""
import io
from unittest.mock import MagicMock

import pytest

from ao3meta import online
from ao3meta.cli import main

URL = "https://archiveofourown.org/works/456"
ALLOW = b"User-agent: *\nDisallow: /works?\nCrawl-delay: 20\n"
WORK = b"""<html><body><dl class="work meta group">
<dd class="language">English</dd></dl>
<div id="workskin"><div class="preface group"><h2 class="title">Synthetic</h2></div>
<div id="chapters">BODY_SENTINEL</div></div></body></html>"""


class Response(io.BytesIO):
    def __init__(self, data, status=200, mime="text/html"):
        super().__init__(data)
        self.status = status
        self.headers = {"Content-Type": mime, "Retry-After": "3600"}

    def getheader(self, key, default=None):
        return self.headers.get(key, default)


@pytest.fixture
def http(monkeypatch):
    conn = MagicMock()
    monkeypatch.setattr(online.http.client, "HTTPSConnection", conn)
    monkeypatch.setattr(online.time, "sleep", MagicMock())
    monkeypatch.setattr(online.time, "time", lambda: 1000)
    return conn.return_value


def robots(data=ALLOW):
    return Response(data, mime="text/plain")


def test_cache_and_interval(http, tmp_path):
    http.getresponse.side_effect = [robots(), Response(WORK)]
    result = online.fetch(URL, tmp_path)
    assert result.title == "Synthetic" and result.work_id == "456"
    assert online.fetch(URL, tmp_path) == result
    assert http.request.call_count == 2
    online.time.sleep.assert_called_once_with(20)
    assert b"BODY_SENTINEL" not in (tmp_path / "metadata.sqlite").read_bytes()
    with pytest.raises(online.OnlineError, match="cooldown"):
        online.fetch(URL + "7", tmp_path)


@pytest.mark.parametrize("code", [301, 401, 403, 429, 503])
def test_stop_and_retry_after(http, tmp_path, code, monkeypatch):
    http.getresponse.side_effect = [robots(), Response(b"", code)]
    with pytest.raises(online.OnlineError, match=str(code)):
        online.fetch(URL, tmp_path)
    monkeypatch.setattr(online.time, "time", lambda: 2100)
    with pytest.raises(online.OnlineError, match="cooldown"):
        online.fetch(URL, tmp_path)
    assert http.request.call_count == 2


@pytest.mark.parametrize("reply", [
    TimeoutError(), Response(b"denied", 403), robots(b"<html>challenge</html>"),
    robots(b"User-agent: *\nDisallow: /works/\n"),
    robots(b"User-agent: AO3MetadataExtractor\nDisallow: /\n"),
])
def test_policy_failure_stops_before_work(http, tmp_path, reply):
    http.getresponse.side_effect = [reply]
    with pytest.raises(online.OnlineError):
        online.fetch(URL, tmp_path)
    assert http.request.call_count == 1


@pytest.mark.parametrize("body", [b"Login", b"CAPTCHA" + WORK, b'<div class="caution">'])
def test_no_gate_bypass(http, tmp_path, body):
    http.getresponse.side_effect = [robots(), Response(body)]
    with pytest.raises(online.OnlineError):
        online.fetch(URL, tmp_path)
    assert http.request.call_count == 2


@pytest.mark.parametrize("url", [URL + "?view_adult=true", URL + "/chapters/9",
                                  "https://elsewhere.invalid/works/42", "http://archiveofourown.org/works/4"])
def test_reject_bad_url(http, tmp_path, url):
    with pytest.raises(online.OnlineError):
        online.fetch(url, tmp_path)
    http.request.assert_not_called()


def test_online_cli(http, tmp_path, monkeypatch):
    monkeypatch.setattr(online.Path, "home", lambda: tmp_path)
    http.getresponse.side_effect = [robots(), Response(WORK)]
    out = tmp_path / "public.json"
    assert main(["--online", URL, "-o", str(out)]) == 0
    assert "Synthetic" in out.read_text("utf-8")
