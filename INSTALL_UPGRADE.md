# 安装与升级 / Installation & Upgrade

适用于 Shiye v1.5.0 发布包（浏览器扩展 1.5.0，Python 1.2.2）。**操作前先在旧版导出全库 JSON 备份（清空搜索/同人圈/完整性筛选，确认导出整个库）；不要删除原浏览器配置或加载目录。** 完整 JSON 备份是唯一可完整恢复的快照备份，CSV 只适合分析、不能用于恢复。

**从 v1.4.1 升级**　无需卸载，Python 1.2.2 用户无需重装。Chrome 和 Edge 在同一加载目录、同一浏览器配置下保留扩展 ID。请确认新文件包含 `import-worker.js`。Firefox 使用临时安装，关闭浏览器前务必保存 JSON。

**Upgrading from v1.4.1**　Clear all filters and export the full JSON backup. Close the manager. For Chrome and Edge, extract the Chromium ZIP over the existing unpacked directory in the same profile, including `import-worker.js`. Reload the extension and refresh AO3 tabs. Check version, work count and language. Do not uninstall first. Firefox users should export before closing the browser and load the unsigned XPI temporarily via `about:debugging#/runtime/this-firefox`. Python 1.2.2 needs no upgrade.

**校验 / Verification**　从同一 Release 下载 `SHA256SUMS`。Windows 使用 `Get-FileHash -Algorithm SHA256 .\shiye-1.5.0-chromium.zip` 对照对应行。下载全部附件后，可在 macOS 执行 `shasum -a 256 -c SHA256SUMS`，在 Linux 执行 `sha256sum -c SHA256SUMS`。

## 1. Chrome / Edge（Chromium 桌面）

### 全新安装

1. 将 `shiye-1.5.0-chromium.zip` 解压到固定目录（例如文档目录下的 `shiye-extension`）。压缩包根目录应直接包含 `manifest.json` 与 12 个其他扩展文件（另含 LICENSE）。
2. 打开 `chrome://extensions`（Chrome）或 `edge://extensions`（Edge），开启右上角“开发者模式”。
3. 点击“加载已解压的扩展”，选择该目录；建议固定到工具栏。
4. 打开一个有权查看的公开 AO3 页面，点击工具栏“拾页”，确认页面类型后点击“采集当前页面”。
5. 不要为扩展开启“允许访问文件网址”或隐身模式访问权限；本扩展不需要它们。

### 原地升级（保留 IndexedDB 与语言偏好）

1. 先在旧版（或当前版本）弹窗/管理页点击“导出 JSON”，保存完整全库备份。管理页有筛选时导出整个筛选集（跨页全部结果），升级前请清空搜索/同人圈/完整性筛选以导出完整库，并确认备份总数；建议同时保留备份文件在独立位置。表头“全选”作用于当前筛选集全部记录（可跨页），删除与导出同样按整个筛选集处理。
2. 关闭管理页/弹窗，保留浏览器配置和原扩展加载目录。
3. 将新版 `shiye-1.5.0-chromium.zip` 解压覆盖到原加载目录（替换旧扩展文件，保留 LICENSE；不要删除目录本身）。
4. 在扩展管理页点击该扩展的“重新加载”，然后刷新已打开的 AO3 页面。
5. 核对扩展版本 1.5.0、作品总数与语言偏好；旧快照、原时间与 1.0/1.1 Exchange 备份仍可读取并兼容补齐 `collections: null`，不会批量改写已有历史快照。
6. 如数据为空，确认当前使用的是同一浏览器配置与加载目录（同一扩展 ID）；仍为空时再从备份“导入备份”恢复。

### 回退

保留旧版解压目录/旧包副本；回退前先在当前版本导出完整 JSON 备份（同样清空筛选并确认总数）。当前扩展（1.5.0）的 IndexedDB 采用 format 2 紧凑无损格式，**1.3.0 及更早的旧版扩展不能直接读取 format 2 数据库**，禁止用旧版直接覆盖原加载目录后继续使用原数据库。降级时请在独立的浏览器配置/环境中加载旧版，再导入之前导出的完整 Exchange 备份恢复；不要让新旧版本同时写入同一配置。旧版客户端不保证能打开新版 Exchange 1.1 备份（含 `collections`），如无法导入请使用旧版可读的完整备份。

## 2. Firefox 桌面（140+，未签名测试版）

### 临时载入（仅测试）

1. 使用**独立的临时 Firefox 配置**（不要使用日常配置），先在旧版导出 JSON 备份。
2. 打开 `about:debugging#/runtime/this-firefox`。
3. 点击“临时载入附加组件”，选择 `shiye-1.5.0-firefox-test.xpi`。
4. 在工具栏/扩展菜单中打开“拾页”，按与 Chromium 相同的方式采集和管理数据。
5. **临时附加组件在 Firefox 重启后会被移除**，需要重新临时载入；请在重启前导出 JSON 备份，重启后重新载入并“导入备份”。

### 正式安装限制

- 当前 XPI 为未签名测试包，不是正式发布版本；普通 Firefox 正式版/发布版默认要求扩展经过 Mozilla 签名。
- 如需正式分发，应通过 Mozilla Add-ons（AMO）提交签名/发布，或按 Mozilla 官方“未签名扩展”/企业策略说明处理；不要通过修改用户浏览器安全配置绕过签名限制。
- 清单使用固定 Gecko ID `{40c84167-6199-4970-8334-d717823b5271}`、`strict_min_version: 140.0` 与 `data_collection_permissions.required: ["none"]`，页面使用 `options_ui` 打开管理器。
- 数据保存在该 Firefox 配置的 IndexedDB；更换配置、卸载或重新临时载入可能使原数据不可用，请先导出备份。

参考 Mozilla 官方文档（发布前请以最新官方页面为准）：
- [Temporary installation in Firefox](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/)
- [Extension signing](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/)
- [Data collection permissions](https://extensionworkshop.com/documentation/develop/data-collection-permissions/)

## 3. Python 工具 1.2.2

要求 Python 3.11+。Windows 本地和三平台 GitHub Actions 已验证，macOS/Linux 尚未手动安装验收。1.2.2 修复快照合并对同秒不同毫秒 UTC 时间的比较，保留胜出原始时间字符串；Exchange 仍为 1.1，兼容旧备份。

### 从 wheel 安装（推荐，已离线验证）

Windows:

```powershell
python -m venv .venv
.venv\Scripts\python -m pip install ao3_metadata_extractor-1.2.2-py3-none-any.whl
.venv\Scripts\python -m ao3meta --help
.venv\Scripts\python -m ao3meta.menu
```

macOS / Linux：

```bash
python3 -m venv .venv
.venv/bin/python -m pip install ao3_metadata_extractor-1.2.2-py3-none-any.whl
.venv/bin/python -m ao3meta --help
.venv/bin/python -m ao3meta.menu
```

离线环境若无法联网安装依赖：使用已包含依赖的 wheel 与本地包缓存，或先在有网络的环境准备同版本依赖；不要从不可信来源安装。上游发布前请核对 wheel SHA-256（见 `SHA256SUMS`）。

### 从干净源码 ZIP 使用 / 开发验证

1. 解压 `shiye-1.5.0-source.zip` 到新目录（不要覆盖原内部仓库）。
2. 准备 Python 3.11+ 与 [uv](https://docs.astral.sh/uv/)；首次 `uv sync --locked` 需要联网取得锁定依赖。
3. Windows 可双击 `启动元数据提取.cmd`（只使用项目内 `.venv`，不会自动联网安装）；或直接使用 CLI：

```powershell
uv run --locked ao3meta examples/synthetic.html -o output/first.json
uv run --locked ao3meta examples/synthetic.html -o output/first.csv
uv run --locked ao3meta examples/synthetic.html --bundle output
uv run --locked pytest -q
node --test browser-tests/model.mjs browser-tests/ui.mjs
```

macOS/Linux 将 `uv run --locked` 与路径分隔符按系统调整；`.cmd` 启动器仅 Windows。菜单 1 单篇，2 列表，3 文件夹，4 导入 JSON，5 合并多个数据集，6 查看报告，7 打开输出目录，0 退出。多个路径用空格分隔，含空格路径用引号包住。

### 常用命令与退出码

```powershell
# 单文件 JSON/CSV（默认拒绝覆盖已有文件；仅在确认可替换时用 --force）
ao3meta "data/book.html" -o output/book.json
ao3meta "data/books" -o output/library.csv
# 显式导入 JSON 备份（扩展备份或旧数组）
ao3meta "exported-backup.json" "data/books" --bundle output
# 受控单公开链接（仅在允许且符合网站规则时使用）
ao3meta --online "https://archiveofourown.org/works/<ID>" -o output/public.json
```

退出码：`0` 成功（可能有质量警告）；`1` 至少一项失败或无可用记录（有效结果仍导出，无结果时保留旧文件）；`2` 参数无效或输出冲突。

## 4. 数据备份、迁移与清理

- **扩展备份**：管理页“导出 JSON”得到完整 Exchange 1.1 快照备份（含作者/摘要）；“导入备份”按作品 ID 合并。2 MiB 及以上的备份分两遍读取，分批解析并在同一事务内写入。校验或写入失败时整批回滚。导入完成前请保持管理页开启。CSV 只适合分析，不用于恢复。新扩展的 IndexedDB 使用 format 2 无损紧凑格式，导出仍保持完整 Exchange；升级/降级前必须先导出完整 JSON 备份，管理页表头“全选”覆盖当前筛选集全部记录（可跨页），清空筛选后导出才是全库；降级请在独立环境用完整 Exchange 恢复，1.3.0 及更早版本不能直接读取 format 2 数据。
- **Python 输出**：`--bundle` 生成新目录（不覆盖旧结果）：`library.json`、`library.csv`、`library.sources.json`、`extraction_report.json`、`exchange.json`。
- **扩展 → Python**：把扩展导出的 JSON 直接作为 `--bundle` 输入。
- **Python → 扩展**：在管理页“导入备份”选择 `exchange.json`。
- **更换浏览器/配置/卸载**：先导出 JSON；原 IndexedDB 可能无法迁移。清空全部会删除作品并重置解析失败计数，但保留界面语言偏好。
- **Python 缓存**：仅使用过 `--online` 时存在 `~/.cache/ao3meta/metadata.sqlite`（含作者/摘要，最长 24 小时）；可手动删除。Python 不修改浏览器数据。
- **不要把真实作品、备份、Cookie、账号、令牌或个人路径日志粘贴到公开 Issue。**

## 5. 故障排查 / Troubleshooting

| 现象 Symptom | 处理 Action |
|---|---|
| 弹窗显示“不支持当前页面” | 确认 URL 为 https `archiveofourown.org` 的作品详情、`/tags/<标签>/works` 或 `/works/search` 公开页面；登录/验证/限制/年龄确认/验证码页不支持。扩展 1.5.0 继续忽略页眉 Log In 控件，如仍误判请记录浏览器版本与页面类型。 |
| 升级后数据为空 | 确认使用同一浏览器配置/扩展加载目录（同一扩展 ID）；重新加载扩展后点击管理页“刷新”；仍为空时从升级前导出 JSON“导入备份”。 |
| Firefox 重启后扩展消失 | 临时附加组件重启后移除是预期行为；重新在 `about:debugging` 临时载入并从 JSON 备份恢复。正式安装需 Mozilla 签名。 |
| Python 命令找不到 | 使用虚拟环境内的 `python -m ao3meta`；确认 Python ≥3.11 且依赖已安装（wheel/uv 锁定环境）。 |
| 输出已存在/覆盖冲突 | 默认拒绝覆盖；确认目标可替换时使用 `--force`，或换用新输出路径。 |
| 遇到 robots 403/网络拒绝 | Python 立即停止且不重试；不要绕过限制。扩展本身无网络请求。 |

## 相关文档 / Related documents

[README](README.md) · [PRIVACY](PRIVACY.md) · [KNOWN_LIMITATIONS](KNOWN_LIMITATIONS.md) · [COMPATIBILITY_REPORT](COMPATIBILITY_REPORT.md) · [docs/browser.md](docs/browser.md)
