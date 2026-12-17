# EPUB 解析器

OPF 发布日期读取第一个有效的 `dc:date`，事件须为 publication 或省略。接受 YYYY-MM-DD 和以 T 或空格分隔的时分、可选秒及小数、可选 Z 或 ±HH:MM / ±HHMM 偏移。验证整个值后保留源日历日，不换算 UTC，也不把 modification 当成发布日期。前言日期仍优先。

- 入口：`ao3meta.epub_parser.parse_epub(path)`，仅处理本地文件，返回契约字段的原始 `dict`；`EpubError` 继承 `ValueError`，统一表示损坏、危险或缺少 AO3 证据。
- 读取流程：`zipfile` 只读打开，先检查全部条目名（拒绝绝对路径、反斜杠、盘符、`..`、重复条目与加密条目）；解析 `META-INF/container.xml` 定位 OPF；用 `defusedxml` 禁止 DTD、实体与外部引用后读取 OPF 的 DC 元数据、manifest、spine 与 guide。
- 前言来源：文件名或 id 为 `title_page` / `preface` 的 XHTML、guide 中的前言/标题页引用、带 `#preface` 的条目，以及首个 spine 中带 `preface` 锚点的 calibre 拆分文件。每个前言文件只保留有界前缀，并在章节标记（章节容器 class/id 或 Chapter 标题）处截断，不扫描章节，首个 spine 可能在有界前缀内包含章节字节。
- 前言解析：在函数内局部导入 `.html_parser.parse_html`（可注入 `parse_html=` 便于独立单测）；单个前言解析失败（`ValueError`）时继续尝试其余前言并回退到 DC。
- 字段合并：前言非空字段优先，OPF DC 按字段回退（title、creator→authors、language、description→summary、date→published_date；identifier/source 只接受作品自身 AO3 URL 或带 AO3 标识方案的数字 ID）。冲突的作品标识直接拒绝；输出仅含 `schema.FIELDS` 中除 `extracted_at` 外的字段，多余键被丢弃。
- 上限与安全：container.xml 64 KiB、OPF 1 MiB、显式前言文件 512 KiB，超出即拒绝；calibre 首个 spine 合并文件只读取 512 KiB 有界前缀。绝不落盘解压、不联网、不扫描章节、不返回正文或注释。
- 测试：`tests/test_epub.py` 使用纯合成 EPUB，并通过注入假解析器避免依赖并行实现的 `html_parser`。尚未获得真实 AO3 EPUB 样本，实际版本兼容性待用户在本地验证。
