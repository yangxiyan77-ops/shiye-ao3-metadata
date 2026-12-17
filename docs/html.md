# HTML 解析说明

`ao3meta.html_parser.parse_html(data: bytes) -> dict` 只接受 UTF-8 字节，使用 BeautifulSoup 的 `html.parser` 解析。输出仅包含 `schema.FIELDS` 中的原始字段，缺失字段省略，不返回正文、Notes 或内部节点。

## 支持的输入

- **作品网页**：以 `dl.work.meta` 为主要依据，读取 `dd.rating`、`dd.warning`、`dd.fandom`、`dd.category`、`dd.relationship`、`dd.character`、`dd.freeform`、`dd.language`、`dd.series` 等标签；`dd.stats` 内嵌套 `dl.stats` 的 `dt`/`dd` 提取 Published、Updated、Completed、Words、Chapters、Comments、Kudos、Bookmarks、Hits。标题、作者和摘要取自 `#workskin .preface` 内的 `.title`、`.byline` 和 `.summary`。
- **下载前言 / 前言 XHTML**：识别 `#preface`，从 `.message` 的链接取作品 URL，从 `.meta dl.tags` 的英文单复数 `dt`/`dd` 取标签，读取 Stats 区块或实际模板中无类名的 `<dt>Stats:</dt><dd>...</dd>` 文本、`h1`、`.byline`，以及 Summary 标签后紧跟的 `blockquote`。

## 识别与边界

- 普通页面即使有 `h1` 或 `<title>` 也不会被当作作品；必须命中作品网页或下载前言结构。空文档、非作品结构或非 UTF-8 输入抛 `ValueError`。
- 摘要只取 `.summary` 区块或 Summary 标签后的 `blockquote`，跳过 `.notes`、下载前言的 Notes 以及 `#chapters` 内容。
- `work_id` 仅来自可信的作品链接：网页 `.preface .title` 的 `/works/<id>` 链接、网页 `head` 中 `link[rel=canonical]` 与 `meta[property=og:url]`，或下载 `#preface .message` 的 AO3 作品 URL。canonical/og:url 仅在已确认的作品网页生效，正文和下载前言中的同类标签忽略；外部链接、系列链接、正文中的数字都不产生 `work_id`，来源之间 ID 冲突时抛 `ValueError`。
- Stats 只从 stats 区块、模板的 `dt`/`dd` 对或叶子段落读取；任何 `blockquote` 中形似 `Published: ... Words: ...` 的用户文本都不作为统计，仍只属于摘要或正文。
- `Chapters: 2/?` 拆为 `chapters_current=2`，总数未知时省略 `chapters_total`，并给出 `completed=False`；`2/2` 为 `True`，`2/5` 为 `False`；缺少章节状态且无 Completed 日期时不填 `completed`。
- 数值移除千位逗号后转为整数；日期保留源 `YYYY-MM-DD` 文本，不推断缺失日期。

## 测试与局限

独立测试见 `tests/test_html.py`，全部使用合成样本，覆盖标签、共同作者、Unicode、缺失字段、连载状态、统计文本、格式错误 HTML 与空 body。R1 另在仓库外对照过 1 份真实下载版 HTML。L2 使用两张真实 Fandom 列表，见[列表解析](listings.md)。浏览器保存的单篇作品页仍无真实样本。
