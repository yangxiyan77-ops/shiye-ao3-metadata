# 拾页 · Shiye — AO3 Metadata

**Version 1.4.1** — 浏览器扩展（Chrome / Edge / Firefox 桌面测试版）与 Python 离线工具（1.2.2）。
一个只处理**元数据**的本地工具：从你有权查看的 AO3 作品页、列表页、已保存 HTML/EPUB 中提取结构化字段，保存在本机，支持 JSON/CSV 导出与浏览器 ⇄ Python 双向互通。本项目不是 AO3/OTW 官方产品，与 AO3/OTW 无隶属关系。

> **v1.4.1** · [下载 / Downloads](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/releases/tag/v1.4.1) · [MIT](LICENSE) · [v1.4.0 跨平台压力记录](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/actions/runs/50209715815) · [兼容性报告](COMPATIBILITY_REPORT.md)

> **升级或回退前请先导出全量 JSON 备份**：管理页“导出 JSON”才是完整 Exchange 1.1 快照（CSV 只适合分析，不能用于恢复）；升级前请清空搜索/同人圈/完整性筛选并确认总数。表头“全选”覆盖当前筛选集全部记录（可跨页），筛选导出同样包含整个筛选集。当前 IndexedDB 使用 format 2 紧凑无损格式，**1.3.0 及更早的扩展不能直接读取**；降级请在独立浏览器配置中加载旧版并导入完整 JSON 恢复，不要直接覆盖原库。Firefox XPI 未签名，仅供独立配置临时加载，重启后会被移除。
>
> **Export a full JSON backup before upgrading or rolling back.** The manager JSON is the complete Exchange 1.1 snapshot backup (CSV is analysis-only); clear search/fandom/completeness filters first. The header checkbox selects the entire filtered set across pages and filtered exports cover all pages. The current IndexedDB format 2 is compact and lossless but cannot be read directly by extension 1.3.0 or older; to downgrade, load the old version in a separate profile and restore the full JSON backup there. The Firefox XPI is unsigned and temporary; it is removed on restart.

## 目录 / Contents

- [产品简介与功能](#产品简介与功能--features)
- [27 个字段](#27-个字段--fields)
- [六种界面语言](#六种界面语言--languages)
- [兼容性与验证矩阵](#兼容性与验证矩阵--compatibility-matrix)
- [安装与升级](#安装与升级--install-and-upgrade)
- [截图（合成数据）](#截图合成数据--screenshots)
- [Python 工具](#python-工具--python-tool)
- [JSON / CSV 与双向互通](#json--csv-与双向互通--exchange)
- [隐私与安全](#隐私与安全--privacy--security)
- [已知限制](#已知限制--known-limitations)
- [常见问题 FAQ](#常见问题-faq)
- [问题反馈](#问题反馈--feedback)
- [许可证与第三方声明](#许可证与第三方声明--license--third-party-notices)

## 产品简介与功能 / Features

**中文**　拾页包含两个可独立使用的离线工具：

1. **浏览器扩展（v1.4.1，Manifest V3）**：仅在用户点击工具栏按钮后，用 `activeTab` + `scripting` 读取当前 AO3 公开页面的 DOM 并解析元数据。支持作品详情页（`/works/<ID>`、`/works/<ID>/chapters/<N>`）、同人圈列表（`/tags/<标签>/works`）与作品搜索（`/works/search`）。无需登录，无需常驻进程。弹窗显示页面类型、数量与采集统计；管理页提供搜索、同人圈筛选、27 字段详情、元数据完整性筛选（待采集详情、缺发布日期、缺合集名称等）、每页 100 条分页（搜索/同人圈/完整性筛选变更回到第一页，删除后夹紧有效页）、跨页勾选、删除所选、二次确认清空、导入合并与 JSON/CSV 导出；表头全选作用于当前筛选集全部记录（可跨页），有筛选时导出整个筛选集。导入按 512 条分批写入但共享同一事务，校验或写入失败整批回滚，重复及历史快照无损；IndexedDB 使用 format 2 紧凑无损存储以降低重复观测占用。数据保存在当前浏览器配置的 IndexedDB。
2. **Python 工具（v1.2.2）**：离线解析本地 HTML（保存的列表页、详情页、下载版前言）与 EPUB，命令行导出 JSON/CSV 或一次性生成完整 bundle（含 `library.json`、`library.csv`、`library.sources.json`、`extraction_report.json`、`exchange.json`）。提供 Windows 中文交互菜单与启动器。默认完全离线；只有显式传入 `--online` 时才受控读取单个公开作品链接，并实时检查 `robots.txt`、限速与冷却。1.2.2 修复快照合并对同秒不同毫秒 UTC 时间戳的比较，保留胜出原时间字符串；Exchange 保持 1.1。

**English**　Shiye ships two independently usable offline tools:

1. **Browser extension (v1.4.1, Manifest V3)** on Chrome, Edge and desktop Firefox (temporary XPI test build): after an explicit user click it reads only the current AO3 public page DOM through `activeTab` and `scripting`, extracts metadata from work detail, fandom listing and work search pages, and stores snapshots in local IndexedDB. Popup shows page kind, count and capture statistics; manager provides search, fandom filter, 27-field detail view, metadata-completeness filters, 100-row pagination (filters reset to page 1 and deletion clamps to a valid page), cross-page selection, selected deletion, two-step clear confirmation, merge-on-import and JSON/CSV export; the header checkbox selects the entire filtered set across pages and filtered exports cover every page. Imports write in batches of 512 within one transaction, rolling back the entire import on validation or write failure while preserving duplicates and historical snapshots; IndexedDB uses compact lossless format 2.
2. **Python tool (v1.2.2)**: offline parser for saved AO3 HTML listings/details/download prefaces and EPUBs, exporting JSON/CSV or a single-pass bundle (`library.json`, `library.csv`, `library.sources.json`, `extraction_report.json`, `exchange.json`). Includes a Chinese interactive menu and Windows launcher. Fully offline by default; only an explicit `--online` call reads one public work URL with live `robots.txt` checks, throttling and cooldown. Version 1.2.2 compares `extracted_at` by UTC instant when merging snapshots, fixing same-second millisecond ties while preserving the original winning timestamp; Exchange remains 1.1.

扩展没有后台脚本、全站主机权限、content script、自动翻页或网络请求；不保存章节正文、原始 HTML 或 Notes。备份与本地数据库包含作者和摘要，请妥善保管。

The extension has no background script, site-wide host permissions, content scripts, automatic pagination or network requests; it does not store chapter text, raw HTML or Notes. Backups and local storage contain author names and summaries; keep them private.

## 27 个字段 / Fields

`work_id`, `source_url`, `title`, `authors`, `fandoms`, `rating`, `archive_warnings`, `categories`, `relationships`, `characters`, `additional_tags`, `language`, `published_date`, `updated_date`, `completed_date`, `words`, `chapters_current`, `chapters_total`, `completed`, `series`, `summary`, `kudos`, `hits`, `bookmarks`, `comments`, `extracted_at`, `collections`。

未知值为 `null`。列表字段（作者、同人圈、预警、分类、关系、角色、附加标签、系列、合集）为有序去重文本数组；计数为非负安全整数；`completed` 为布尔值；日期为 `YYYY-MM-DD`；`extracted_at` / `captured_at` 为 ISO 8601 UTC。合集 `collections` 为 Exchange 1.1 追加的第 27 项，旧版 26 字段备份可继续导入并补 `null`。详见 [Exchange 格式](docs/exchange.md) 与 [解析契约](docs/contract.md)。

The 27th field `collections` was appended in Exchange 1.1; legacy 26-field backups remain importable and lazily gain `collections: null`. Unknown values are always `null`. List fields are ordered, deduplicated string arrays; counts are non-negative safe integers; dates use `YYYY-MM-DD`; timestamps are ISO 8601 UTC.

## 六种界面语言 / Languages

简体中文（默认）、English、Français、Deutsch、Español、Русский。弹窗与管理页顶部的地球下拉按钮可切换语言，两页即时同步，选择保存在当前浏览器配置的扩展 `localStorage` 中；重启浏览器后保留。作品数据、字段键、JSON/CSV 导出内容不受语言切换影响。扩展管理页的安装名称与描述由浏览器显示。

Use the globe selector in the popup or manager to switch between Simplified Chinese (default), English, French, German, Spanish and Russian. Both views update immediately and remember the choice in extension local storage. Work data, field keys and JSON/CSV exports are not changed by the interface language.

## 兼容性与验证矩阵 / Compatibility matrix

[工具栏修复验证 / Toolbar regression](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/actions/runs/50259251974) · Windows 和 macOS 的 Chrome、Edge、Firefox 以及 Ubuntu 的 Chrome、Firefox 均通过。测试覆盖 380px 窄窗口、六种语言与 100%、125%、150% CSS 模拟缩放。Linux Edge 未运行。本次未重跑大规模压力测试。

The toolbar fix passed automated tests on Windows and macOS (Chrome, Edge, Firefox) and Ubuntu (Chrome, Firefox). The tests use synthetic data and CSS zoom. Large-scale results below refer to v1.4.0.

| 平台 Platform | Chrome | Edge | Firefox (desktop) | 说明 Notes |
|---|---|---|---|---|
| Windows 11 x64 | 159.0.8154.59 ✅ 功能 + 合成 5 万 | 159.0.4402.55 ✅ 功能 + 合成 5 万 | 159.0 ✅ 功能（未跑大规模压力） | **本地隔离实测**：合成数据、双向互通、原地升级；Firefox 用 Selenium 4.55.0 / geckodriver 0.37.1 临时载入实际测试 XPI |
| macOS 15.8.3 Intel | 158 ✅ 5 万及快照 | 158/159 ✅ 5 万及快照 | — | 云端压力复测 50209715815；Intel 搜索/翻页观测变慢，需同环境复核 |
| macOS 15.8.3 Apple 芯片 | 158 ✅ 1 万及快照；5 万跳过 | 159 ✅ 1 万及快照；5 万跳过 | — | 5 万被脚本空闲内存保护（<1.6 GiB）跳过，对应任务失败；**整体压力非全绿** |
| Ubuntu | 159.0.8154.58 ✅ 5 万 | ❌ 沙箱启动失败 | 161 ✅ 基础集成（未跑大规模） | Ubuntu Edge 因 SUID 沙箱错误未加载扩展 |
| Safari / iOS / Android | 不支持 Not supported | — | — | 本轮不支持 |

- 扩展： Chromium 解压安装与 Firefox 未签名临时 XPI；Firefox 正式安装/分发需要 Mozilla 签名（AMO），详见 [安装与升级](INSTALL_UPGRADE.md) 与 [已知限制](KNOWN_LIMITATIONS.md)。
- Python 1.2.2 要求 Python 3.11+。Windows 本地使用 Python 3.14.8，三个云端系统使用 Python 3.12。双击启动器仅限 Windows。
- [跨平台压力与集成复测 50209715815](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/actions/runs/50209715815) 使用隔离浏览器和合成数据，**整体非全绿**（Ubuntu Edge 沙箱启动失败；Apple 芯片 Mac 的 5 万条因内存保护跳过；Firefox 未跑大规模压力；Intel 搜索/翻页观测变慢）。用户已知上述限制并授权发布；详见[兼容性报告](COMPATIBILITY_REPORT.md)与[已知限制](KNOWN_LIMITATIONS.md)。
- GitHub Actions and local runs used isolated profiles and synthetic pages; no live AO3 account was used. macOS/Linux were only validated in automated/cloud runs, not manually on personal devices.

## 安装与升级 / Install and upgrade

### 浏览器扩展

**Chrome / Edge 桌面**（已实测）

1. 退出前先在旧版弹窗/管理页导出全部 JSON 备份（清空筛选并确认总数；CSV 不能用于恢复）。
2. 将 `shiye-1.4.1-chromium.zip` 解压到固定目录（根目录直接包含 `manifest.json`），不要使用临时目录。
3. 打开 `chrome://extensions` 或 `edge://extensions`，开启开发者模式，选择“加载已解压的扩展”并选中该目录；可固定工具栏。
4. 升级时把新文件覆盖到原加载目录，在扩展管理页点击“重新加载”，刷新 AO3 标签页；保持浏览器配置与扩展 ID 以保留原 IndexedDB 和语言偏好。

**Firefox 桌面 140+（未签名测试）**

1. 使用独立的临时浏览器配置；先在旧版导出 JSON 备份。
2. 打开 `about:debugging#/runtime/this-firefox`，选择“临时载入附加组件”，打开 `shiye-1.4.1-firefox-test.xpi`。
3. 临时附加组件在 Firefox 重启后会被移除，且可能需要重新加载；正式分发必须经 Mozilla 签名或在 AMO 发布。详见 [安装与升级](INSTALL_UPGRADE.md) 与 Mozilla 官方说明。

详细步骤、升级/回滚、数据保留、故障排查见 [INSTALL_UPGRADE.md](INSTALL_UPGRADE.md) 与 [docs/browser.md](docs/browser.md)。

### Python 工具

独立虚拟环境安装（已离线验证 wheel 与源码一致，可联网环境也可用 pip）：

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install ao3_metadata_extractor-1.2.2-py3-none-any.whl
.venv\Scripts\ao3meta --help
.venv\Scripts\python -m ao3meta.menu
```

macOS/Linux 对应使用 `.venv/bin/python`、`.venv/bin/ao3meta`。从干净源码 ZIP 使用时，在干净源码目录准备 Python 3.11+ 与 uv，首次执行 `uv sync --locked`（需要联网取得依赖），之后可离线运行：

```powershell
uv run --locked ao3meta examples/synthetic.html -o output/first.json
uv run --locked ao3meta examples/synthetic.html -o output/first.csv
uv run --locked pytest -q
```

Windows 源码目录也可双击 `启动元数据提取.cmd`（自动使用项目内 `.venv`，不会自动联网安装）。Python 不会修改浏览器数据；升级扩展后应确认版本号与作品总数。

## 截图（合成数据） / Screenshots

以下图片由隔离无头浏览器（Chrome）真实渲染，使用仓库内**合成数据**；未访问线上 AO3，未使用真实作品、用户浏览器配置或私有样本。弹窗截图中“已识别页面/采集结果”由隔离测试桥接返回合成记录，界面与扩展代码为真实运行。新截图可用 `node browser-tests/screenshots.mjs <浏览器> extension docs/screenshots` 重新生成。

**弹窗（简体中文）**
![弹窗 简体中文](docs/screenshots/popup-zh.png)

**六种界面语言 / Six interface languages**（合成数据的隔离截图，非拼接伪造）

| 简体中文 | English | Français |
|---|---|---|
| ![popup zh](docs/screenshots/popup-zh.png) | ![popup en](docs/screenshots/popup-en.png) | ![popup fr](docs/screenshots/popup-fr.png) |
| **Deutsch** | **Español** | **Русский** |
| ![popup de](docs/screenshots/popup-de.png) | ![popup es](docs/screenshots/popup-es.png) | ![popup ru](docs/screenshots/popup-ru.png) |

**管理页（完整性统计与筛选）**
![管理页](docs/screenshots/manager-zh.png)

**完整性筛选：待采集详情（合成数据）**
![完整性筛选](docs/screenshots/manager-completeness-zh.png)

**作品详情（27 字段，含合集与完整性）**
![作品详情](docs/screenshots/manager-detail-zh.png)

**JSON / CSV 导出示例（扩展实际生成的 Blob 内容节选）**
![导出示例](docs/screenshots/export-example-zh.png)

**Python 双向互通示意**
![Python 互通](docs/screenshots/python-interop-zh.png)

## Python 工具 / Python tool

**中文**　Python 1.2.2 支持：

- 本地单篇/文件夹扫描：`.html`、`.htm`、`.epub`，跳过符号链接；只读取有界前言（HTML 2 MiB、EPUB 512 KiB），不导出章节正文。
- 保存的 Fandom/搜索列表页逐卡解析与按可信 `work_id` 去重合并，输出 JSON/CSV 与可选 `--provenance` 来源报告。
- `--bundle <output_root>` 一次解析生成 `library.json`、`library.csv`、`library.sources.json`、`extraction_report.json` 与 `exchange.json`（Exchange 1.1 快照，可直接导入扩展）。
- 导入扩展导出的 JSON 备份、旧版数组 JSON（显式指定文件）。
- `--online "https://archiveofourown.org/works/<ID>"` 单公开链接受控读取：仅标准 HTTPS 无查询参数，实时 `robots.txt`，无登录/Cookie/跳转/重试，请求间隔至少 15 秒，套接字超时 12 秒，拒绝后冷却至少 15 分钟并遵守 `Retry-After`。本地缓存 `~/.cache/ao3meta/metadata.sqlite` 保存限速状态与公开元数据（含作者和摘要），最长 24 小时，不保存原始页面。测试环境曾遇 `robots.txt` 403，未请求真实作品。

**English**　Python 1.2.2 parses authorized local AO3 HTML listings, details, downloaded prefaces and EPUBs offline; deduplicates only by reliable `work_id`; writes JSON/CSV or a single-pass bundle with `exchange.json`; imports extension JSON backups and explicit legacy arrays. `--online` is opt-in for a single canonical public work URL with live `robots.txt`, no login/cookies/redirects/retries, minimum 15 s request interval, 12 s socket timeout and at least 15 min cooldown. Local SQLite stores throttle state and metadata including authors/summaries for up to 24 hours; raw pages are not cached. Search results, real EPUBs and online live fetching remain limited as recorded in [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md).

## JSON / CSV 与双向互通 / Exchange

- **JSON（AO3 Metadata Exchange 1.1）**：`schema_version` 为 `"1.1"`，`snapshots` 保存观测记录（`kind`、`captured_at`、`record`）；导入兼容 `"1.0"` 旧备份。JSON 是完整快照备份，建议优先使用。
- **CSV**：带 UTF-8 BOM 的 27 列合并结果；列表单元格是 JSON 数组，空单元格表示未知（`null`），以公式字符开头的文本会加单引号防护。CSV 适合分析，不用于恢复备份。
- **扩展 → Python**：管理页“导出 JSON”的文件可直接作为 `--bundle` 输入：

```powershell
uv run --locked ao3meta "exported-backup.json" "data/books" --bundle output
```

- **Python → 扩展**：将 Python 生成的 `exchange.json` 在扩展管理页“导入备份”，按作品编号重放快照并合并字段，不覆盖整条记录，重复快照不重复保存。
- 两端共用同一套 27 字段白名单（Exchange 1.1）；Python 无可靠 ID 的本地单篇仍保留在 Python 主表，但不进入可交换集合。

The extension JSON backup is accepted directly by Python `--bundle`; Python `exchange.json` is imported by the manager. Both replay snapshots and merge by work ID. Both sides share the 27-field Exchange 1.1 whitelist. See [docs/exchange.md](docs/exchange.md).

## 隐私与安全 / Privacy & security

详见 [PRIVACY.md](PRIVACY.md)。要点：

- **扩展**只申请 `activeTab` 与 `scripting`；没有 `host_permissions`、`content_scripts`、`background`，CSP `connect-src 'none'`。只有用户点击后才在已校验的 https AO3 公开路由当前页解析 DOM；不翻页、不自动访问链接、不登录、不绕过验证/限制/年龄确认、不请求网络、不云同步、无遥测。只存结构化元数据，不保存正文、原始 HTML 或 Notes。IndexedDB 与备份含作者/摘要，请保存在受信任设备。
- **Python** 默认离线，只读本地文件并写本地输出；`--online` 需显式选择并遵守网站规则。日志/终端与输出文件名可能含用户本地路径，分享前请检查。请遵守 [AO3 服务条款](https://archiveofourown.org/tos) 与 [自动化访问 FAQ](https://archive.transformativeworks.org/tos_faq?language_id=en)；不要绕过访问控制、批量抓取、违规商用、训练违规商业生成式 AI 或用于对作品收费的服务。
- 错误或恶意文件：EPUB 解析拒绝路径穿越、过大元数据、实体展开与损坏 ZIP；HTML 解析使用有界前缀。扩展不执行页面脚本，不读取 Cookie/账号。

## 已知限制 / Known limitations

详见 [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md)。摘要：

- 真实样本仅覆盖 1 份授权下载版 HTML 与 2 页真实授权 Fandom 列表（离线）；合成测试覆盖详情/搜索/EPUB/多语言/升级/互通。未验证真实登录线上页面、真实搜索结果页、具名合集真实页或真实 EPUB。
- 浏览器验收使用隔离配置与离线/合成数据；Firefox 仅临时未签名 XPI，未验证正式签名、重启保留、线上 activeTab 授权或真实工具栏点击；Firefox 未跑大规模性能。macOS/Linux 仅做云端自动化/压力验证，个人设备手动安装仍待验证；Safari/移动端不支持。
- 跨平台压力复测 50209715815 **整体非全绿**：Ubuntu Chrome 与 Intel Mac Chrome/Edge 合成 5 万条及快照通过；Apple 芯片 Mac 两浏览器 1 万条及快照通过，5 万条因脚本内存保护（空闲内存低于 1.6 GiB 跳过）未完成；Ubuntu Edge 沙箱启动失败未加载扩展；Intel 搜索/翻页观测变慢，需同环境复核。完整说明见 [KNOWN_LIMITATIONS.md](KNOWN_LIMITATIONS.md)。
- 列表摘要/标签/折叠标签可能不全；无自动翻页或在线刷新；Python EPUB 仅合成测试，OPF 仅支持常见日期格式。
- 全量 JSON 备份（Exchange 1.1）是唯一完整恢复方式；CSV 只适合分析。升级/降级前请先导出完整 JSON（清空筛选并确认总数）。1.3.0 及更早扩展不能直接读取当前 format 2 数据库；降级请在独立配置中导入完整备份。导入仍一次性解析整份 JSON，超大文件、超长作品历史与低内存设备可能受限。
- 界面六种语言未经母语人工审校；扩展管理页名称/描述由浏览器固定显示。
- 代码采用 [MIT 许可证](LICENSE)。该许可不覆盖用户采集的作品及第三方内容。

## 常见问题 FAQ

**Q：扩展会上传数据或访问网络吗？**
A：不会。扩展无 `host_permissions`/`background`/`content_scripts`，CSP `connect-src 'none'`，只在点击时解析当前 AO3 公开页面 DOM；没有遥测、云同步或第三方上传。Python 默认离线，`--online` 是显式单链接选项。

**Q：为什么弹窗显示“不支持当前页面”？**
A：只支持 `https://archiveofourown.org` 的作品详情、同人圈列表与作品搜索公开路由；登录、验证、访问限制、年龄确认、验证码、非 AO3 页面或结构不符页面按设计拒绝。请确认浏览器地址与页面是否公开可读。

**Q：数据存在哪里？如何备份/迁移？**
A：扩展数据在浏览器当前配置的 IndexedDB（`ao3-metadata`，1.4.1 使用 format 2 紧凑无损格式），界面语言在扩展 `localStorage`；更换配置文件、卸载扩展或移动目录可能使原数据不可用。随时在管理页清空筛选并导出 JSON 留作完整全库备份，再在另一配置“导入备份”合并；CSV 不能用于恢复。表头“全选”和筛选导出都覆盖当前筛选集全部记录（可跨页），升级/降级前务必确认导出的是全库。1.3.0 及更早版本不能直接读取 format 2 数据库；降级请在独立配置中使用完整 JSON 备份恢复，不要用旧版覆盖原库。Python 输出在用户指定目录；`library.json`/`library.csv` 与 `exchange.json` 可长期保存（含作者和摘要）。

**Q：采集会保存小说正文吗？**
A：不会。只提取 27 个元数据字段；HTML/EPUB 只读有界前言，不导出章节正文、原始 HTML 或 Notes。

**Q：可用 `--online` 批量抓取吗？**
A：不要。`--online` 只接受单个标准 HTTPS 公开作品链接，无自动翻页、无重试、有限速与冷却，并实时检查 `robots.txt`；请遵守 AO3 条款与当地法律，勿用于违规商业用途。

**Q：Firefox 可以永久安装吗？**
A：本轮交付的是未签名测试 XPI，只能在独立配置中通过 `about:debugging` 临时载入，重启后移除；正式分发需要 Mozilla 签名（如通过 AMO）。详见 Mozilla 官方扩展签名说明。

**Q：macOS/Linux 能用吗？**
A：云端压力/集成复测中 Ubuntu Chrome 与 Intel Mac Chrome/Edge 的合成 5 万条通过，Apple 芯片 Mac 两浏览器 1 万条及快照通过（5 万条因脚本内存保护跳过），Ubuntu Edge 沙箱启动失败，Firefox 未跑大规模性能；个人电脑上的手动安装与在线操作仍需验证。参阅 [安装说明](INSTALL_UPGRADE.md) 与 [兼容性报告](COMPATIBILITY_REPORT.md)。

**Q：许可证是什么？**
A：本项目采用 [MIT](LICENSE)。第三方依赖的许可见 [第三方声明](THIRD_PARTY_NOTICES.md)。

## 问题反馈 / Feedback

请通过 [GitHub Issues](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/issues) 反馈版本、操作系统、浏览器、复现步骤和预期结果。请使用合成数据，勿提交小说、个人数据、凭据或完整数据库。

Use [Issues](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/issues) with synthetic examples and reproduction steps. Keep personal information and credentials private.

## 许可证与第三方声明 / License & third-party notices

本项目采用 [MIT 许可证](LICENSE)。分发代码或其重要部分时，请保留版权声明和许可全文。第三方依赖另见 [第三方声明](THIRD_PARTY_NOTICES.md)。

Shiye is licensed under the [MIT License](LICENSE). Retain the copyright and permission notices with copies or substantial portions of the software. See [third-party notices](THIRD_PARTY_NOTICES.md) for dependencies.

---

发布与验证细节：[变更日志](CHANGELOG.md) · [发布说明](RELEASE_NOTES.md) · [安装与升级](INSTALL_UPGRADE.md) · [已知限制](KNOWN_LIMITATIONS.md) · [兼容性报告](COMPATIBILITY_REPORT.md) · [隐私说明](PRIVACY.md) · [第三方声明](THIRD_PARTY_NOTICES.md) · [浏览器扩展](docs/browser.md) · [CI](docs/ci.md) · [解析契约](docs/contract.md) · [Exchange](docs/exchange.md)
