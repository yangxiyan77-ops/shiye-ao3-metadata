# 解析器契约

合成样本参考 [AO3 网页模板](https://github.com/otwcode/otwarchive/blob/master/app/views/works/_meta.html.erb) 和 [下载前言](https://github.com/otwcode/otwarchive/blob/master/app/views/downloads/_download_preface.html.erb)。网页用 dl.work.meta、dd.*、作品 preface、嵌套 stats。下载 HTML 的 #preface 内有 p.message、dl.tags 与英文 dt/dd、单个 Stats 文本、h1、.byline 和紧随 Summary 标签的 blockquote。不能把 Notes 当摘要。EPUB 按 container.xml 定位 OPF，优先读前言与 DC 元数据，不扫描章节。已核验 1 份真实下载版 HTML，另已核验两张真实 Fandom 列表。其余真实格式仍待验证。

## 模块边界

所有模块在 src/ao3meta，使用相对导入。字段定义见 schema.Metadata，FIELDS / LIST_FIELDS / COUNT_FIELDS 均为元组。解析器输出原始 dict，仅允许契约字段；缺失可省略或 None，多值字段 list[str]，系列名保留源顺序。计数允许原始字符串，章节必须拆成 chapters_current 与 chapters_total（未知可用 ?）。显式未知总数的连载作品 completed=False，完全缺失章节状态则 None。不猜日期。标题和作者不能推断 ID。只提取作品自身 URL 或数字 ID，不从任意正文、摘要、系列链接推断。不返回文档、正文或注释。

- html_parser.parse_html(data: bytes) -> dict。允许 UTF-8 作品网页、下载前言和前言 XHTML，非作品抛 ValueError。不得以普通 h1 或 title 作为唯一识别依据。
- epub_parser.parse_epub(path: pathlib.Path) -> dict。对前言可调用 html_parser.parse_html，独立测试可注入假解析器。不得解包到磁盘。拒绝危险或损坏输入。
- cleaning.normalize(raw: dict) -> dict。按契约清洗，保留 URL 和 ID 供 schema.build 核对。整数非负，ISO 日期，布尔值和列表，缺失 None。不要生成 extracted_at。
- export.write_json(rows: list[dict], path: pathlib.Path) 和 export.write_csv(rows: list[dict], path: pathlib.Path)。按 FIELDS 顺序，CSV 列表为 JSON 数组，空值空单元格，UTF-8 BOM，防表格公式。调用方负责临时路径和覆盖策略。
- 构建流程整合解析器 → normalize → build → 质量检查和去重 → 导出。时间为 UTC ISO 8601，唯一身份依据为可靠的 AO3 work_id。

L2 新增 [列表与合并规则](listings.md)。parse_listing 返回页面类型与卡片列表，离线批次通过 process 保留来源，主表契约不变。

## v1.2.0

第 27 个字段 collections 为名称数组或 null，独立于 series。网页、下载 HTML 及 EPUB 前言复用同一清洗规则。仅采纳元数据中的合集名。统计数字不能作为名称。Published、Updated、Completed 各自独立。单章或章节数相等只能决定布尔状态，不填日期。参见 [合成详情](../shared/detail.html) 与 [交换规范](exchange.md)。
