# 离线列表解析和来源规则

## 输入与输出

- `pipeline.read_records(path)` 返回来源种类和原始记录列表。单篇为 download、detail 或 epub。`listing.parse_listing(data)` 识别 fandom 和 search，非列表交给单篇解析。`extract_file` 仍只接受单篇。批量使用 `process([Path("books")])`，结果见 `batch.rows`、`batch.provenance`、`batch.errors`。
- 只处理本地 UTF-8 HTML 有界前缀（2 MiB）。按 ol.work.index 中的作品卡片或独立 li.work.blurb 定位，排除单篇结构。根据标题、标签路径、筛选表单、主区域类别区分来源。证据不足的列表可能被归为 search。空列表或不支持的页面作为单个文件失败。无可靠链接或标识矛盾的卡片单独失败，其余仍导出。
- 真实页面中，h4.heading 的作品链接给出 ID 和标题，rel=author 排除赠送对象，h5.fandoms 和 ul.tags 提供标签，ul.required-tags 提供分级、分类和状态。dl.stats 读取计数，p.datetime 只作 updated_date，缺失的 published_date、completed_date 保持空值。列表上显示的匿名署名保留为 Anonymous。
- 只导出保存文件中的摘要和标签，不跟随链接。possible_summary_truncation 表示末尾省略号或折叠标记，可能属于作者标点。folded_tags 或 truncated_tags 提醒标签可能不全，未出现提示也不能保证完整。
- 目录递归时跳过浏览器 *_files/saved_resource.html 中不超过 8 KiB、含脚本且无可见文本的空辅助页。显式指定文件时不跳过。日志用序号标记，不写原始文件名。

## 合并

按可靠作品 ID 分组，按首次出现顺序导出。缺少 ID 的单篇独立保留。每个字段仅在有值的快照中选择，0 和 false 有效。不同非空值产生 conflict_字段名 提示。合并后再次检查日期和章节矛盾。缺失字段可由不同快照补入，结果不代表某个统一时刻的完整状态。

|字段|选取顺序|
|---|---|
|标题、作者、标签、摘要、发布与完结日期等|单篇详情与下载 HTML 同级优先，其次 EPUB，最后列表。平级依次看质量问题更少、字段更全、文件修改时间更晚、输入更靠前。多值字段使用整组，避免混入旧标签。|
|更新日期、字数、章节和完结状态|先比较该快照更新日与完结日中较晚的一天，再用上面的规则。|
|Kudos、Hits、Bookmarks、Comments|各自优先文件修改时间较晚者，同时间优先详情页、下载、EPUB、列表，再按输入顺序。无需单调增长，不相加。|
|extracted_at|该组最晚的程序提取 UTC 时间。|

文件修改时间可能随复制变化，无法证明网站快照的新旧。人工复核时请查看各自的保存页面，尤其是跨日期冲突的章节和互动数。

## 来源报告

`--provenance report.json` 仅用于离线。报告内的 records 顺序与主表一致。sources 记录来源类型、文件号、卡片号、文件修改时间（Unix 纳秒）、采集时间和来源提示。文件号从 1 开始，按输入先后、目录内文件排序后再下钻子目录，卡片号从 1 开始。selected 映射非空业务字段到从 0 开始的来源下标。conflicts 是不同非空值的字段名，warnings 给出质量提示。errors 列出失败位置和异常类型。主表和报告各自写出，失败时检查退出码。没有有效记录时保留旧文件。

```python
import json
from pathlib import Path

report = json.loads(Path("output/library.sources.json").read_text(encoding="utf-8"))
for row in report["records"]:
    if "hits" in row["conflicts"]:
        index = row["selected"]["hits"]
        print(row["work_id"], row["sources"][index])
```

列表里 dd.collections 有时只是指向作品合集页的计数链接。只读本页提供的名称，保持名称中的逗号。计数或未显示名称时保留 null。列表与详情按相同 Work ID 合并，不自动访问作品。
