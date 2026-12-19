# 拾页 · Chrome / Edge / Firefox

本地开发分支在 v1.4.1 之上优化导入，尚未发布。下文的安装包名和历史验收对应已发布版本。
This branch includes unreleased import changes. Package names and historical checks below refer to the published version.

已发布扩展版本 **1.4.1**（Manifest V3）。扩展与 Python 工具 1.2.2 共用 AO3 Metadata Exchange 1.1（27 字段），详见 [交换格式](exchange.md)、[隐私说明](../PRIVACY.md)、[安装升级](../INSTALL_UPGRADE.md) 与 [已知限制](../KNOWN_LIMITATIONS.md)。

## 安装（中文）

- **Chrome / Edge**：解压发布包中的 `shiye-1.4.1-chromium.zip` 到固定目录（压缩包根目录直接含 `manifest.json` 等 12 个扩展文件和 LICENSE）。打开 `chrome://extensions` 或 `edge://extensions`，开启开发者模式，选择“加载已解压的扩展”，选中该目录；可固定到工具栏。无需启动 Python 或联网。不要为扩展开启本地文件访问权限或隐身模式访问权限。
- **Firefox 桌面 140+（未签名测试）**：使用独立临时配置，打开 `about:debugging#/runtime/this-firefox`，选择“临时载入附加组件”，打开 `shiye-1.4.1-firefox-test.xpi`。重启后临时附加组件会被移除；正式分发需要 Mozilla 签名。详见 [Mozilla 临时安装](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/) 与 [签名说明](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/)。
- **升级/回退**：先在旧版导出全量 JSON 备份（清空搜索/同人圈/完整性筛选并确认总数，CSV 不能恢复）；Chromium 保留浏览器配置与原加载目录，用新文件覆盖并在扩展管理页“重新加载”，刷新 AO3 页面；Firefox 重新临时载入新版 XPI 后导入备份。不要卸载扩展，以免丢失原 IndexedDB。1.3.0 及更早版本不能直接读取当前 format 2 数据库，降级请在独立浏览器配置中用完整 Exchange 备份恢复。

## 界面语言 / Interface language（中文）

弹窗或管理页顶部的地球下拉按钮可选择：简体中文（默认）、English、Français、Deutsch、Español、Русский。两页即时同步，选择保存在当前浏览器配置的扩展 `localStorage`，重启后保留。作品数据、字段键、JSON 与 CSV 导出内容不受语言切换影响。扩展管理页中的名称与描述由浏览器固定显示。

## 使用（中文）

1. 正常访问有权查看的 `https://archiveofourown.org` 公开页面：单篇作品（`/works/<ID>`、`/works/<ID>/chapters/<N>`）、同人圈列表（`/tags/<标签>/works`）或作品搜索（`/works/search`）。无需登录；页眉的 Log In 控件不影响识别。登录、验证、访问限制、年龄确认、验证码或结构不符页面返回“不支持当前页面”。
2. 点击工具栏“拾页”，弹窗先显示识别到的页面类型与数量；确认后点击“采集当前页面”。
3. 弹窗显示新增、重复、失败与当前总数。管理页可搜索标题/作者、按同人圈筛选、查看 27 字段详情（含合集 `collections`）、使用元数据完整性筛选（全部作品、有/缺发布日期、有完结日期、有/缺合集名称、待采集详情）、分页浏览（每页 100 条，支持页码与上一页/下一页；搜索、同人圈或完整性筛选变更回到第一页，删除后夹紧到有效页）、删除所选、二次确认清空全部。表头全选作用于当前筛选集全部记录（可跨页），页面显示选择范围与数量提示；跨页勾选会在删除确认框汇总数量，确认后一并删除。
4. 管理页“导出 JSON”得到完整 AO3 Metadata Exchange 1.1 快照备份；“导出 CSV”得到当前合并结果的 27 列 CSV（UTF-8 BOM）。有筛选（关键词、同人圈或完整性）时导出整个筛选集（跨页全部结果，不仅是当前页），分页不影响导出范围。
5. “导入备份”选择版本化 JSON 备份，兼容 Exchange 1.0/1.1，按作品 ID 合并快照；重复快照不重复保存，非空字段按来源规则互补而非整条覆盖。此分支对不小于 2 MiB 的备份在专用线程分两遍读取，先找数组元素边界，再按最多 512 条、约 512 KiB 的批次解析，在同一事务写入。校验或写入失败会整批回滚。小文件仍按原方式解析。保持管理页开启，等导入完成再关闭。管理页按需加载完整详情。
6. Python 侧：把扩展导出的 JSON 作为 `--bundle` 显式输入（例如 `uv run --locked ao3meta "exported-backup.json" "data/books" --bundle output`）；把 Python 生成的 `exchange.json` 在管理页“导入备份”恢复。详见 [README](../README.md)。

## 权限、隐私与边界（中文）

- 仅申请 `activeTab` 与 `scripting`；无后台脚本、无 `host_permissions`、无 `content_scripts`、无 `background`，CSP `connect-src 'none'`，无外部字体/图片/脚本。DOM 脚本只在用户点击后临时注入，校验当前标签为 https AO3 公开路由且 `location.href` 未变后才解析当前 DOM。
- 不翻页、不自动访问链接、不登录、不绕过验证/限制/年龄确认、不读取或提交 Cookie、不请求网络、不云同步、无遥测。登录、验证、限制、拒绝访问或结构不符页面不支持采集。
- 只保存结构化元数据，不保存章节正文、原始页面 HTML 或 Notes。IndexedDB 数据库 `ao3-metadata` 保存在当前浏览器配置；更换配置、卸载或移动扩展目录可能使原数据库不可用。语言偏好存于扩展 `localStorage`，上次解析失败计数与作品库分开记录。
- 扩展内部将同一作品的重复观测以 format 2 紧凑格式存入 IndexedDB：共享未变化的业务内容、独立保存每条观测的来源、原始采集/提取时间及互动或详情变化；导出仍是完整 Exchange 1.1 快照，可无损往返。旧版扩展无法直接读取 format 2 数据库；降级前请先导出完整 JSON 备份，并在独立浏览器配置中用完整 Exchange 备份恢复，不要直接用旧版覆盖后继续使用原库。
- 备份与本地数据库包含作者和摘要，可能敏感；只保存在受信任设备。请遵守 [AO3 FAQ](https://archive.transformativeworks.org/tos_faq?language_id=en) 与站方规则；站方可随时限制自动化访问。不要用于绕过访问控制、批量自动访问、付费分发或违规商业/训练用途。详见 [PRIVACY.md](../PRIVACY.md)。

## 验证与限制（中文）

本地实测：Windows 11 x64 的 Chrome 159.0.8154.59、Edge 159.0.4402.55 与 Firefox 159.0（未签名临时 XPI）均通过隔离配置验收：

- Chrome/Edge：解压发布包到项目外全新目录，用 node-only 合成数据检查验证 12 个文件加载、合成作品导入去重、六语言双向同步与重启持久化、完整性筛选、分页/跨页选择/筛选全集导出、JSON/CSV 导出、二次确认清空；仓库合成检查覆盖 format 2 紧凑无损存储、512 条分批跨批去重、晚到错误整批回滚、写入中断回滚与并发；Windows 本机合成 5 万条首次导入 Chrome 中位数 6086 ms（旧 8897 ms）、采样 JS 堆峰值 35.9 MiB（旧 161.2 MiB），Edge 单轮 6566 ms（旧 9857 ms）、35.9 MiB（旧 161.3 MiB），采样不含进程总内存。
- Firefox：Selenium 4.55.0 + geckodriver 0.37.1 临时载入实际测试 XPI，验证弹窗、管理页、DOM 合成测试、存储、六语言、导出、删除以及 1024 条分批回滚/跨批去重；未跑 5 万条大规模压力。web-ext lint 0 错误、1 个 Android 最低版本警告。
- 跨平台压力复测（[Actions 50209715815](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/actions/runs/50209715815)，测试分支 `ci/perf-77807d4`，扩展源码与发布版本一致，**整体非全绿**）：Ubuntu Chrome 与 Intel Mac Chrome/Edge 的合成 5 万条及快照场景通过；Apple 芯片 Mac Chrome/Edge 的 1 万条与快照通过，5 万条因脚本空闲内存保护（低于 1.6 GiB 跳过）未执行；Ubuntu Edge 因沙箱启动错误未加载扩展；Firefox 未跑大规模压力；Intel 搜索/翻页观测变慢。详细数字和限制见 [COMPATIBILITY_REPORT.md](../COMPATIBILITY_REPORT.md)。
- 截图（`docs/screenshots/`）由隔离 Chrome 真实渲染合成数据生成；弹窗截图的页面识别/采集结果由隔离测试桥接返回合成记录，未访问线上 AO3，未使用真实作品/用户配置。

限制：真实样本仍只有 1 份授权下载版 HTML 与 2 页 Fandom 列表；浏览器验收为授权离线元数据 DOM/合成数据/DOM 测试桥接，不是登录线上页面；未验证真实搜索结果页、真实 EPUB 浏览器页、具名合集真实页；macOS/Linux 仅云端自动化/压力验证，个人设备手动安装仍待验证；Firefox 正式签名/重启保留/真实工具栏点击/系统下载落盘未验证；六种界面语言未经母语审校。详见 [COMPATIBILITY_REPORT.md](../COMPATIBILITY_REPORT.md)、[KNOWN_LIMITATIONS.md](../KNOWN_LIMITATIONS.md)。

---

## Install (English)

- **Chrome / Edge**: unzip `shiye-1.4.1-chromium.zip` from the release package into a permanent folder (the zip root contains `manifest.json`, 11 other extension files and LICENSE). Enable Developer mode on `chrome://extensions` or `edge://extensions`, choose Load unpacked and select that folder. Pin the toolbar action if desired. No Python process or network is needed. Do not enable file-URL or incognito access for the extension.
- **Firefox desktop 140+ (unsigned test build)**: use a disposable profile, open `about:debugging#/runtime/this-firefox`, choose Load Temporary Add-on and select `shiye-1.4.1-firefox-test.xpi`. Temporary add-ons are removed on Firefox restart; formal distribution requires Mozilla signing. See the Mozilla links above.
- **Upgrade / rollback**: export the full JSON library first after clearing search/fandom/completeness filters and checking the total (CSV is not a backup). Keep the browser profile and original unpacked path; replace files and reload the extension, then refresh the AO3 tab. For Firefox, load the new temporary XPI and import the backup. Avoid uninstalling so the local IndexedDB remains available. Version 1.3.0 and older cannot read the current format 2 database directly; to downgrade, restore the full Exchange backup in a separate profile.

## Use (English)

1. Open a permitted public `https://archiveofourown.org` work detail (`/works/<ID>`, `/works/<ID>/chapters/<N>`), fandom listing (`/tags/<tag>/works`) or work search (`/works/search`). The header Log In panel does not block signed-out public pages. Login, challenge, restricted, age-gate or unrecognized pages are unsupported.
2. Invoke the toolbar action “拾页”. The popup shows the detected page kind and count; press the capture button to save the current DOM.
3. The popup reports added, duplicate, failed and total counts. The manager provides title/author search, fandom filter, 27-field detail view (including `collections`), completeness filters (all, published/unpublished, dated, collected/unnamed, pending detail), pagination (100 rows per page with page numbers and previous/next; filter changes reset to page 1 and deletion clamps to a valid page), selected deletion and two-step clear confirmation. The header checkbox selects the entire filtered set across pages; the UI shows the selection scope and count, and the delete confirmation sums all selected works across pages before deleting them together.
4. Manager Export JSON produces an AO3 Metadata Exchange 1.1 snapshot backup; Export CSV produces the current merged 27-column CSV (UTF-8 BOM). Active search/fandom/completeness filters restrict both results and exports to the entire filtered set across all pages, not only the current page.
5. Import backup accepts versioned Exchange 1.0/1.1 JSON, replays snapshots and merges by work ID; duplicate snapshots are not stored twice and non-null fields complement rather than overwrite the whole record. On this branch a dedicated worker indexes backups of 2 MiB or more, then parses batches of up to 512 items targeting 512 KiB. One transaction covers all batches. Invalid records or write failures roll back the entire import. Keep the manager open until it finishes. Smaller files use the original parser. Full details load on demand.
6. Python side: pass an extension JSON backup directly to `--bundle`; import Python's `exchange.json` through the manager. See [README](../README.md).

## Permissions, privacy and limits (English)

- Only `activeTab` and `scripting`; no background script, `host_permissions`, `content_scripts` or `background`, with CSP `connect-src 'none'` and no external fonts/images/scripts. The DOM script is injected only after a user click, after the active tab URL passes the exact https AO3 public-route check while `location.href` remains unchanged.
- No automatic page-by-page capture of AO3 pages, automatic link following, login, access-control bypass, cookie access, network requests, cloud sync or telemetry. Only structured metadata is stored; chapter text, raw page HTML and Notes are excluded. IndexedDB (`ao3-metadata`) stays in the current browser profile; changing profiles, uninstalling or moving the extension may lose the old database. Language preference is stored in extension local storage; the last capture-failure count is separate from the library.
- Internally the extension stores repeated observations of a work in IndexedDB format 2: unchanged business content is shared while each observation keeps its own source, original capture/extraction times, and interaction or detail changes. Exported data remains full Exchange 1.1 snapshots and round-trips losslessly. Older extension versions (1.3.0 and earlier) cannot read format 2 directly; before upgrading or downgrading, export a full JSON backup (clear search/fandom/completeness filters and verify the total; CSV is not a backup), and restore the complete Exchange backup in a separate browser profile instead of overwriting the database and continuing with the old version. The manager header checkbox selects the entire filtered set across pages; exports and deletions follow the whole filtered set.
- Backups and local storage contain author names and summaries and may be sensitive; keep them on trusted devices. Follow the [AO3 FAQ](https://archive.transformativeworks.org/tos_faq?language_id=en) and site rules.

## Verification and limits (English)

Local verification on Windows 11 x64 passed for Chrome 159.0.8154.59, Edge 159.0.4402.55 and Firefox 159.0 (unsigned temporary XPI) using isolated profiles: package-independent Chromium checks (12 extension files plus LICENSE, synthetic works, six languages, completeness filters, pagination/cross-page selection/filtered export, JSON/CSV, clear confirmation), synthetic DOM regressions, format 2 lossless storage, 512-record batching with cross-batch dedup, late-validation rollback, injected IDB put rollback and concurrent overlapping saves. Firefox temporary XPI passed popup/library/DOM/storage/languages/exports/deletion plus 1024-record rollback/cross-batch dedup; it was not run through the 50k stress script. web-ext 10.10.0 lint reported 0 errors and one Firefox-Android minimum-version warning. Windows synthetic 50k first import: Chrome median 6086 ms vs 8897 ms before, sampled JS heap peak 35.9 MiB vs 161.2 MiB; Edge 6566 ms vs 9857 ms and 35.9 MiB vs 161.3 MiB (heap sampling excludes total process memory).

Cross-platform stress rerun ([Actions 50209715815](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/actions/runs/50209715815), test branch `ci/perf-77807d4`, extension tree matching this release) is **not fully green**: Ubuntu Chrome and Intel Mac Chrome/Edge passed synthetic 50k and snapshot scenarios; Apple-silicon Mac Chrome/Edge passed 10k and snapshots but 50k was skipped by the script's free-memory guard (<1.6 GiB) and those jobs failed; Ubuntu Edge failed to start due to a SUID sandbox error and never loaded the extension; Firefox was not stress-tested; Intel search/pagination timings were slower than the previous run and need same-environment rechecks. See [COMPATIBILITY_REPORT.md](../COMPATIBILITY_REPORT.md) for evidence and caveats.

Limits: real samples remain one authorized download HTML and two Fandom listings; browser acceptance uses authorized offline metadata DOM, synthetic data and an isolated test bridge, not live logged-in pages. Real search results, real EPUB browser pages and named-collection live pages are not verified. macOS/Linux results are automated cloud runs only; manual installation on personal devices is pending. Firefox signing, restart persistence of temporary add-ons, live toolbar click and system download saving are unverified; six languages have no native-speaker review. See [COMPATIBILITY_REPORT.md](../COMPATIBILITY_REPORT.md) and [KNOWN_LIMITATIONS.md](../KNOWN_LIMITATIONS.md).
