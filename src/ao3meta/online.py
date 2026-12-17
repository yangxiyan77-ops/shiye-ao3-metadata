"""单链接、无登录、禁止跳转。SQLite 在本机串行化访问，只缓存元数据。"""

import http.client
import json
import re
import sqlite3
import time
from contextlib import closing
from email.utils import parsedate_to_datetime
from pathlib import Path

from protego import Protego

from .cleaning import normalize
from .html_parser import parse_html
from .prefix import read_prefix
from .schema import Metadata, build, canonical

HOST = "archiveofourown.org"
AGENT = "AO3MetadataExtractor/0.1"
INTERVAL = 15
TTL = 86400
MAX_ROBOTS = 512 * 1024


class OnlineError(Exception):
    def __init__(self, message: str, delay: float = 900):
        super().__init__(message)
        self.delay = delay


def _retry_delay(header: str | None) -> float:
    if header:
        try:
            seconds = (int(header) if header.isdigit()
                       else parsedate_to_datetime(header).timestamp() - time.time())
            return max(900, float(seconds))
        except (TypeError, ValueError, OverflowError, OSError):
            pass
    return 900


def _get(path: str) -> bytes:
    # 直接向固定 HTTPS 主机请求，不携带账户状态，不跟随重定向。
    with closing(http.client.HTTPSConnection(HOST, timeout=12)) as conn:
        conn.request("GET", path, headers={"User-Agent": AGENT, "Accept-Encoding": "identity"})
        with conn.getresponse() as response:
            if response.status != 200:
                raise OnlineError(f"HTTP {response.status}: stopped; no retries",
                                  _retry_delay(response.getheader("Retry-After")))
            mime = response.getheader("Content-Type", "").split(";")[0].strip().lower()
            if path == "/robots.txt":
                data = response.read(MAX_ROBOTS + 1)
                if mime != "text/plain" or len(data) > MAX_ROBOTS:
                    raise OnlineError("invalid robots response")
                return data
            if mime not in {"text/html", "application/xhtml+xml"}:
                raise OnlineError("unexpected work response")
            return read_prefix(response)


def _policy(url: str) -> float:
    body = _get("/robots.txt").decode("utf-8-sig")
    if not re.search(r"(?im)^\s*user-agent\s*:\s*[^\s#]", body):
        raise OnlineError("robots policy unavailable")
    rules = Protego.parse(body)
    if not rules.can_fetch(url, AGENT):
        raise OnlineError("robots disallows this URL")
    delay = max(INTERVAL, rules.crawl_delay(AGENT) or 0)
    rate = rules.request_rate(AGENT)
    if rate:
        if rate.start_time is not None or rate.end_time is not None:
            raise OnlineError("restricted request window")
        delay = max(delay, rate.seconds)
    if delay > 120:
        raise OnlineError("crawl interval too long", delay)
    return delay


def _download(wid: str, delay: float) -> Metadata:
    time.sleep(delay)
    data = _get("/works/" + wid)
    # 遇到登录、年龄确认或挑战页面即停止，不请求第二个版本。
    if re.search(rb'(?i)(captcha|challenge-platform|cf-chl-|restricted login|'
                 rb'adult content warning|class=["\x27]caution)', data):
        raise OnlineError("interstitial or challenge")
    raw = parse_html(data)
    if not raw.get("title") or not re.search(rb'(?i)<dl\b[^>]*\bwork\b[^>]*\bmeta\b', data):
        raise OnlineError("public work header not found")
    return build(normalize(raw), requested_id=wid)


def _fetch(db: sqlite3.Connection, wid: str) -> Metadata:
    db.execute("CREATE TABLE IF NOT EXISTS records (id TEXT PRIMARY KEY, expires REAL, value TEXT)")
    db.execute("CREATE TABLE IF NOT EXISTS gate (id INTEGER PRIMARY KEY, until_time REAL)")
    db.execute("BEGIN IMMEDIATE")
    now = time.time()
    db.execute("DELETE FROM records WHERE expires <= ?", (now,))
    cached = db.execute("SELECT value FROM records WHERE id=?", (wid,)).fetchone()
    if cached:
        return Metadata(**json.loads(cached[0]))
    gate = db.execute("SELECT until_time FROM gate WHERE id=1").fetchone()
    if gate and gate[0] > now:
        raise OnlineError("local cooldown active; try later")

    delay = INTERVAL
    try:
        delay = _policy(canonical(wid))
        row = _download(wid, delay)
    except OnlineError as exc:
        delay = max(delay, exc.delay)
        raise
    except (TimeoutError, OSError, http.client.HTTPException) as exc:
        delay = max(delay, 900)
        raise OnlineError("network error or timeout; stopped") from exc
    except Exception as exc:
        delay = max(delay, 900)
        raise OnlineError("unusable policy or public work; stopped") from exc
    finally:
        db.execute("INSERT OR REPLACE INTO gate VALUES(1, ?)", (time.time() + delay,))
        db.commit()
    db.execute("INSERT OR REPLACE INTO records VALUES(?, ?, ?)",
               (wid, time.time() + TTL, json.dumps(row.to_dict())))
    db.commit()
    return row


def fetch(url: str, cache_dir: Path | None = None) -> Metadata:
    match = re.fullmatch(r"https://archiveofourown\.org/works/([1-9][0-9]*)/?", url)
    if not match:
        raise OnlineError("expected https://archiveofourown.org/works/<id> without query")
    folder = cache_dir or Path.home() / ".cache" / "ao3meta"
    try:
        folder.mkdir(mode=0o700, parents=True, exist_ok=True)
        with closing(sqlite3.connect(folder / "metadata.sqlite", timeout=0)) as db:
            return _fetch(db, match[1])
    except (sqlite3.Error, OSError, ValueError, TypeError) as exc:
        raise OnlineError("cache unavailable or another request is in progress") from exc
