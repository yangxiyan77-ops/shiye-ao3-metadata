# 变更日志 / Changelog

本项目遵循语义化版本：浏览器扩展与 Python 工具可独立升级。AO3 Metadata Exchange 当前为 1.1（27 个字段，兼容导入 1.0）。

## 1.5.0 — 2026-12-19 · 大备份与重复导入 / Large and repeated imports

- 2 MiB 及以上的 JSON 由本地专用线程先扫描记录边界，再分批解析。所有批次共用一个事务，校验或写入失败时回滚。管理页按需读取详情。
- 优化首次写入和相同快照的重复导入。按作品 ID 合并，保留不同时间、互动变化和详情补全的历史。现有 27 字段、Exchange 1.1、IndexedDB format 2、权限和 Python 1.2.2 均不变。
- Large JSON backups now use a two-pass local worker. Imports remain atomic. The manager loads details on demand. Reimporting identical snapshots preserves distinct history. The Python package, exchange format and extension permissions are unchanged.
- [安装升级 / Upgrade](INSTALL_UPGRADE.md) · [兼容性及未验证项 / Test scope](COMPATIBILITY_REPORT.md)

## 1.4.1 — 2026-12-18 · 管理页工具栏 / Management toolbar

- 修复法语等长按钮标签在窄屏放大时溢出的问题。六种语言新增布局回归检查。
- Long toolbar labels wrap on narrow screens at high zoom. Added regression checks for all six locales.
- Python 1.2.2、Exchange 1.1、IndexedDB 格式与扩展权限保持不变。

## 1.4.0 — 2026-12-18 · 分页搜索、紧凑存储与大批量导入优化 / Pagination, compact storage & bulk-import performance

- 浏览器扩展 1.4.0：管理页每页 100 条分页（六语言页码、上一页/下一页、页码摘要），搜索/同人圈/完整性筛选变更重置第一页，删除/导入/刷新后夹紧有效页；跨页勾选保留，表头全选明确覆盖整个筛选集，删除确认框汇总跨页数量，筛选导出包含整个筛选集。搜索索引按数据版本/语言/筛选键缓存并在语言切换、删除、刷新后失效。
- 快照存储：IndexedDB 采用 format 2 紧凑无损格式，同一作品的重复观测共享未变化的业务内容，独立保留来源 `kind`、原始 `captured_at`/`extracted_at`、`legacy_schema`、互动指标变化与详情补全；旧版全量条目读取兼容并在保存时迁移，重复等价快照不发起写入。导出仍为完整 Exchange 1.1 快照，清库回导逐值一致。**1.3.0 及更早扩展不能直接读取 format 2 数据库；升级/降级前请先导出全量 JSON 备份，降级在独立浏览器配置中用完整 Exchange 备份恢复。**
- 大批量导入：按 512 条分批写入但共享同一个 IDB 读写事务，校验或写入失败整批回滚；主键预读、字段打分复用与摘要/分页 `count` 减少快照展开。Windows 合成 5 万作品首次导入 Chrome 中位数 8897→6086 ms、采样 JS 堆峰值 161.2→35.9 MiB；Edge 9857→6566 ms、161.3→35.9 MiB（堆采样不含进程总内存）。仍一次性读取并解析整份 JSON，超大文件、超长作品史与低内存设备仍可能受限。
- 修复（1.3.0 后）：Python 1.2.2 按 UTC 瞬间比较 `extracted_at`（修复同秒 `Z` 与毫秒/`+00:00` 混用时的快照合并），保留胜出原始时间字符串，Exchange 保持 1.1；扩展重复快照等价键规范化 UTC 毫秒但保留原值；损坏 JSON 导入错误按六语言显示且不拼接引擎原文/输入；380px 窄屏与 100/125/150% 缩放下弹窗/管理页无横向溢出或按钮裁切。
- 发布验证与限制：Windows 本地 265 项 Python、20 项 Node、Chrome/Edge 集成与打包检查、Firefox 临时测试 XPI、独立导入回归通过。跨平台压力复测 [Actions 50209715815](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/actions/runs/50209715815) **整体非全绿**：Ubuntu Chrome 与 Intel Mac Chrome/Edge 合成 5 万条及快照通过；Apple 芯片 Mac Chrome/Edge 1 万条及快照通过，5 万条因脚本空闲内存保护（低于 1.6 GiB 跳过）未完成；Ubuntu Edge 沙箱启动失败未加载扩展；Firefox 未跑大规模性能；Intel 搜索/翻页观测变慢。用户已知上述限制并授权发布。

## 1.3.0 — 2026-12-17 · 桌面跨浏览器兼容与公开发布准备 / Desktop compatibility & release preparation

- 浏览器扩展 1.3.0：统一 WebExtension Promise/`browser` 与 Chromium `chrome` 回调 API 适配，Chromium（Chrome/Edge）与 Firefox 共享同一套扩展源码（12 个文件）。
- Firefox 测试包：`tools/package.py` 从同一审计源生成 Chromium ZIP 与 Firefox 未签名测试 XPI；Firefox 清单使用 `options_ui`、`browser_specific_settings.gecko`（固定 ID、`strict_min_version: 140.0`、`data_collection_permissions: none`）。正式分发仍需 Mozilla 签名。
- 跨平台 CI：新增三 OS（Ubuntu/Windows/macOS）GitHub Actions 工作流，最小权限 `contents: read`、无 secrets、隔离临时配置、仅合成数据，构建并保留扩展产物（上传 `dist/chromium.zip`、`dist/firefox.xpi`，保留 14 天）。
- 发布文档与证据：双语 README（含隔离浏览器真实渲染的合成数据截图）、隐私说明、第三方许可与依赖清单、安装升级指南、已知限制、兼容性报告、发布说明与 SHA256SUMS；干净无历史公开源码树与 ZIP（不含内部协作文档、历史、配额工具、日志或真实样本）。
- Python 1.2.1 修复同毫秒保存的快照导出后再次导入时互动指标可能变化的问题。扩展保留 27 字段、Exchange 1.1、IndexedDB 结构、六语言偏好与原有最小权限。
- 安全修复（1.0.1 起保留）：游客公开页面页眉中的 Log In 控件不再导致误拦截；登录、验证、访问限制、年龄提示与验证码页仍拒绝。

## 1.2.0 — 2026-12-17 · collections、Exchange 1.1 与完整性界面 / Collections, Exchange 1.1 & completeness UI

- 新增第 27 字段 `collections`（合集名列表，未知 `null`，追加在 `extracted_at` 后保持旧列顺序）。
- Exchange 升级为 1.1，保留旧 1.0 备份与数组导入兼容；旧详情快照可带 `legacy_schema: "1.0"` 标记，不批量改写 IndexedDB，读取时惰性补齐并按作品合并写回。
- 管理页增加全库元数据完整性统计与筛选（待采集详情、缺发布日期/合集名称、有完结日期/合集名称等），上次解析失败数量与作品库分开记录；详情页显示 27 字段与合集。
- Python 1.2.0 同步解析与导出 `collections`，新增跨来源合并与兼容性回归；Exchange 往返保留旧详情来源。

## 1.1.0 — 2026-12-17 · 六种界面语言 / Six interface languages

- 弹窗与管理页新增地球语言选择器：简体中文（默认）、English、Français、Deutsch、Español、Русский；两页即时同步，重启后保留。
- 界面文案全部本地化；作品数据、字段键与 JSON/CSV 导出内容保持原样；扩展权限与数据格式不变。

## 1.0.1 — 2026-12-17 · 游客公开页页眉兼容 / Signed-out public page header compatibility

- 修复公开作品页因页眉 `#login`/密码控件被误判为不支持的问题；保留对真实访问限制、登录页、挑战/验证码页的拒绝逻辑。
- 新增游客页眉正例与限制页负例回归。

## 1.0.0 — 2026-12-16 · 浏览器扩展与 Python 统一验收 / Unified extension & Python release

- 扩展 1.0.0：MV3，`activeTab` + `scripting`，无后台/全站权限/网络；弹窗、管理页、IndexedDB 快照合并、JSON/CSV 导出与版本化 JSON 导入、二次确认清空。
- Python 工具：离线 HTML/EPUB/列表解析、CLI、中文菜单、`--bundle` 一次解析；Exchange 1.0（26 字段）双向互通。
- 隔离 Chrome/Edge 验收：授权离线样本元数据 DOM（1 份下载 HTML + 2 页 Fandom 列表共 40 卡片）字段零差异、39 部作品合并、恢复零差异。

## 0.5.0 — 2026-12-16 · 双向互通 / Bidirectional exchange

- 扩展 JSON 备份作为 Python `--bundle` 输入；Python `exchange.json` 在扩展管理页导入恢复；快照重放合并、不覆盖、不重复保存。

## 0.4.0 — 2026-12-16 · MV3 扩展 / MV3 extension

- 扩展独立工具：当前 AO3 公开页面 DOM 解析（26 字段）、弹窗/管理页、IndexedDB 本地存储、无网络/无后台；下载版 Summary 边界与列表解析回归。

## 0.3.0 — 2026-12-16 · Windows 菜单 / Windows launcher & menu

- Python Windows `启动元数据提取.cmd` 与中文交互菜单、离线 bundle 报告与覆盖率。

## 0.2.0 — 2026-12-16 · 离线列表与来源 / Offline listings & provenance

- 保存的 Fandom/搜索列表逐卡解析、按可靠 `work_id` 合并、可选 `--provenance` 来源报告、JSON/CSV 导出与质量提示。
