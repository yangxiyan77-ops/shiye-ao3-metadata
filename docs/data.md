# 清洗与导出

本文说明 `cleaning.normalize` 与 `export.write_json` / `export.write_csv` 的行为。依据 `docs/contract.md` 与 `schema.py`，自动化测试使用合成样本，另对 1 份真实下载版 HTML 完成双格式逐字段核对。

## 清洗 normalize(raw)

`normalize(raw=None)` 接受解析器原始字典或 `None`，返回按 `FIELDS` 顺序排列的字典，只包含契约字段并去掉 `extracted_at`（该字段只由 `schema.build` 生成）。`raw` 中的 `body`、`notes` 等未识别键一律忽略且不进入输出；非映射输入抛 `TypeError`。缺失、空串与空白值输出 `None`，不补默认值、不猜日期、不生成其他字段。

| 字段类别 | 处理 |
| --- | --- |
| `work_id`、`source_url` | 仅做 NFC、空白压缩与去首尾空白；整数 `work_id` 转字符串。不做 URL/ID 格式校验、不互相推断，留给 `schema.build` 核对。 |
| `title`、`rating`、`language`、`summary` | NFC，所有空白（含换行、制表符、不换行空格）压缩为单个空格并去首尾；空串变 `None`。 |
| 9 个列表字段（`authors`、`fandoms`、`archive_warnings`、`categories`、`relationships`、`characters`、`additional_tags`、`series`、`collections`） | 逐项做上述文本规范化，丢弃空项，按首次出现顺序稳定去重（不排序，系列保留源顺序）。字符串输入视为单个条目，**不按逗号拆分**，标签内逗号原样保留。空列表或全空项输出 `None`。非列表/元组/字符串输入输出 `None`。 |
| 7 个计数字段（`words`、`chapters_current`、`chapters_total`、`kudos`、`hits`、`bookmarks`、`comments`） | 非负整数。接受 `int` 或字符串；字符串允许规范千位逗号（如 `1,234`、`12,345,678`）。负数、小数、`bool`、`?`、非法分组（如 `1,23`）与非数字文本输出 `None`。 |
| 3 个日期字段（`published_date`、`updated_date`、`completed_date`） | 严格 `YYYY-MM-DD` 真实日历日期（拒绝 `2023-02-29`、`2024-1-1` 与带时间字符串），输出规范 ISO 日期；也接受 `date`/`datetime` 对象并取其日期。非法或缺失输出 `None`。 |

### completed 推断

按以下优先级决定 `completed`，输出 `True`、`False` 或 `None`：

1. 原始 `completed` 为布尔值时原样保留（`True`/`False`）。
2. 存在有效 `completed_date` → `True`。
3. `chapters_current`、`chapters_total` 或原始 `completed` 含显式未知标记 `?` → `False`；章节中的 `?` 在计数字段本身输出 `None`，不编造数字。
4. 当前与总数均为非负整数且总数大于 0：当前等于总数 → `True`；当前小于总数 → `False`；当前大于总数（数据不一致）→ `None`。
5. 其余情况（章节状态完全缺失、仅有单侧章节数、总数为 0 等）→ `None`。

`normalize` 是幂等的：对输出再次清洗结果不变。

## 导出 export

两个函数都接受字典列表（也接受带 `to_dict()` 的 `Metadata` 等对象），只按 `FIELDS` 顺序读取白名单字段，未识别键（如 `body`）不会导出。调用方负责临时路径、父目录与覆盖策略。

### write_json(rows, path)

- 写 UTF-8 **无 BOM** 的 JSON 数组，`ensure_ascii=False`，缩进 2，末尾换行；非 ASCII 文本保持可读。
- 每个对象都含全部 `FIELDS` 键且顺序一致；缺失字段写 `null`。列表保持为 JSON 数组，`None` 为 `null`。不转义公式文本（JSON 不会被表格当作公式）。

### write_csv(rows, path)

- 写 UTF-8 **带 BOM**（`utf-8-sig`）CSV，行结束符 `\n`。即使 `rows` 为空也写出 `FIELDS` 表头行。
- `None`/缺失 → 空单元格；列表类字段 → 紧凑 JSON 数组（如 `["Fluff, Hurt/Comfort","Angst"]`），可用 `json.loads` 还原，标签内逗号不拆分、不丢顺序；布尔值写 `True`/`False`；整数写十进制文本。
- **公式注入防护**：任意单元格文本首字符为 `=`、`+`、`-`、`@`、制表符 `\t` 或回车 `\r` 时，前置单引号 `FORMULA_ESCAPE = "'"`（见 `export.FORMULA_ESCAPE` / `FORMULA_PREFIXES`）。这是单向转义，不回解；列表单元格以 `[` 开头，不受影响；表头固定为字段名，不转义。正常文本、已以 `'` 开头的文本和含逗号/引号/换行的文本仅由标准 CSV 引号规则处理。

## 范围与局限

- 不包含跨作品去重、质量检查或 `schema.build` 身份核对；这些由整合流程负责。
- 导出不校验也不重新清洗数据；假定输入来自 `normalize`/`build`。若列表字段收到非列表值，CSV 会按普通文本写出。
- 空白压缩会合并摘要中的换行与段落分隔；日期只接受 `YYYY-MM-DD`（不把带时间的 ISO 字符串截成日期）；公式转义不可逆；非法的 `?` 语义冲突输入按上述优先级处理。
- 所有测试使用合成样本，未验证真实 AO3 数据与版本差异。

## 测试

`tests/test_data.py` 覆盖白名单与缺失、NFC/空白、稳定去重与逗号保留、计数与千位分隔符、日期校验、`completed` 推断与幂等、JSON/CSV 往返、空表表头、公式转义与无正文导出。运行：

```text
python -B -m pytest -q tests/test_data.py
```
