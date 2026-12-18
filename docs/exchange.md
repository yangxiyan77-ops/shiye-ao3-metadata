# AO3 Metadata Exchange 1.1

UTF-8 JSON 对象，schema_version 导出为字符串 "1.1"，导入兼容 "1.0"，snapshots 为观测记录数组。每次观测的必填项为 kind（fandom、search、detail、download、epub 或 import）、captured_at 和 record。详见 [合成数据](../shared/example.json) 与 [对应列表](../shared/list.html)。

record 为 27 个字段，未知值一律 null。work_id 是正整数的十进制字符串，source_url 为 https://archiveofourown.org/works/ 加该 ID。无可靠 ID 的本地单篇可保留在 Python 主表，不进入可交换集合。标题、分级、语言、摘要为文本。authors、fandoms、archive_warnings、categories、relationships、characters、additional_tags、series、collections 为有序去重文本数组。words、chapters_current、chapters_total、kudos、hits、bookmarks、comments 为非负安全整数。completed 为布尔值。published_date、updated_date、completed_date 使用 YYYY-MM-DD，不相互补写。extracted_at 是程序实际提取的 UTC 时间，captured_at 为浏览器实际观测时间或本地文件修改时间的近似值。两者使用 ISO 8601 UTC，精度到秒或毫秒。合并时以毫秒比较快照，舍去不足一毫秒的部分。互动指标在同毫秒优先采用详情页，跨毫秒采用较新非空值。审计记录保留原文件的纳秒时间。

还原数据时重放快照并重新按 ID 合并，不能把重叠快照相加。数组格式 library.json 用于分析，不携带原始来源。优先用版本化交换文件备份。交换文件含作者和摘要，请自行保管。

双向流程：扩展管理页“导出 JSON”得到的备份可直接作为 Python `--bundle` 的显式输入（Python 侧 `extracted_at` 为程序提取时间，`captured_at` 保留浏览器观测时间，精度到毫秒）；Python `--bundle` 生成的 `exchange.json` 可在扩展管理页“导入备份”按作品编号合并恢复。CSV 只表示当前合并结果，不用于备份恢复。两端均可导入有可靠 ID 的 26 或 27 字段数组，来源记为 import，以 extracted_at 作为观测时间。数组不含多来源历史。

The extension manager JSON backup is accepted directly by Python `--bundle`; Python `exchange.json` is accepted by extension import. Both directions replay snapshots and merge by work ID rather than adding or overwriting overlapping observations. CSV is a merged view, not a backup.

## 兼容 1.0

第 27 列 collections 追加在 extracted_at 后面，命名合集为非空字符串数组，未知为 null。CSV 空单元格表示未知，已知时为 JSON 数组。每个数组项保留名称内部逗号，经 NFC 和空白清洗后按源顺序去重。多个来源按原有字段优先级整组选取，快照保留其他观测。

旧版 26 列记录补 collections=null。只有从旧版升级且缺合集的 detail 快照可带额外的顶层快照属性 `legacy_schema: "1.0"`，不占作品字段。新详情无此标记，合并后即可分别判断“未检查”与“快照未提供”。1.1 备份的 record 必须包含全部 27 项。旧客户端不保证能打开新备份。

Exchange 1.1 appends nullable collections to the 26 original columns. Each collection name is one string, even when it contains commas. Upgraded detail snapshots carry legacy_schema "1.0" until superseded for coverage purposes by a current detail capture. Both clients read legacy 1.0 backups and identified row arrays. Use Exchange for full provenance.

扩展内部 IndexedDB 可以使用紧凑无损存储格式共享同一作品的重复观测内容，但导出的 Exchange JSON 仍保持完整 1.1 快照、来源与原始时间，可无损回导。旧版扩展无法直接读取新内部存储格式；降级前请先导出完整 JSON，并在独立浏览器配置中通过完整 Exchange 备份恢复。
