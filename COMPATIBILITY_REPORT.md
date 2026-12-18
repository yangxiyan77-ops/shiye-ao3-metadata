# 兼容性报告 / Compatibility Report — Shiye v1.4.1

[工具栏修复验证 / Toolbar regression](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/actions/runs/50259251974) · Windows 和 macOS 的 Chrome、Edge、Firefox 以及 Ubuntu 的 Chrome、Firefox 均通过。测试覆盖 380px 窄窗口、六种语言与 100%、125%、150% CSS 模拟缩放。Linux Edge 未运行。本次未重跑大规模压力测试。

The toolbar fix passed automated tests on Windows and macOS (Chrome, Edge, Firefox) and Ubuntu (Chrome, Firefox). The tests use synthetic data and CSS zoom. Large-scale results below refer to v1.4.0.

## v1.4.0 历史基线 / Previous baseline

**验收环境**：Windows 11 x64 本机；Python 3.14.8（wheel 要求 ≥3.11）；Node.js 24.21.0；uv 0.12.22；Chrome 159.0.8154.59；Edge 159.0.4402.55；Firefox 159.0（未签名临时 XPI，功能回归证据来自发布前开发分支记录，本次发布未重跑大规模压力）。所有测试使用临时隔离配置与合成/授权离线数据，不访问线上 AO3，不操作用户日常浏览器配置。

**本版范围**：浏览器扩展 1.4.0（分页/搜索缓存/跨页选择、format 2 紧凑无损存储、512 条分批单事务批量导入、UTC 毫秒快照去重、本地化错误与窄屏布局修复）；Python 1.2.2（按 UTC 瞬间比较 `extracted_at` 并保留原字符串）；AO3 Metadata Exchange 1.1（27 字段，兼容导入 1.0）；IndexedDB 数据库结构未升表，权限仍仅 `activeTab` + `scripting`。

## 矩阵 / Matrix

| 平台 Platform | Chrome | Edge | Firefox 桌面 | 验证范围 Verification |
|---|---|---|---|---|
| Windows 11 x64 | 159.0.8154.59 ✅ 本地功能/集成 + 合成 5 万 | 159.0.4402.55 ✅ 本地功能/集成 + 合成 5 万 | 159.0 ✅ 功能回归（未跑大规模压力） | 隔离配置、合成数据；本版 clean clone 重新运行 Python/Node/Chrome/Edge/打包/wheel/导入回归 |
| macOS 15.8.3 Intel | 158 ✅ 合成 5 万及快照 | 158/159 ✅ 合成 5 万及快照 | — | Actions 50209715815；本轮精确搜索/翻页观测变慢，需同环境复核 |
| macOS 15.8.3 Apple 芯片 | 158 ✅ 1 万及快照；5 万因内存保护跳过 | 159 ✅ 1 万及快照；5 万因内存保护跳过 | — | Actions 50209715815；对应 5 万任务显示失败，不能当作通过 |
| Ubuntu | 159.0.8154.58 ✅ 合成 5 万 | ❌ 沙箱启动失败，未加载扩展 | 161 ✅ 基础集成（未跑大规模） | Actions 50209715815；Linux Edge 未验证 |
| Safari / 移动端 | 不支持 | — | — | 本轮不支持 |

**压力复测整体非全绿**，用户已知测试环境限制并明确授权发布；未为本次发布重跑 5 万压力脚本。

## 云端验证 / GitHub Actions

[运行 50209715815](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/actions/runs/50209715815) · 提交 `5243dc0` · 分支 `ci/perf-77807d4`（仅测试提交；扩展目录树与本版发布源码一致）· 整体状态 failure：

| 任务 | 结果 | 说明 |
|---|---|---|
| ubuntu-latest / chrome | success | Chrome 159.0.8154.58 合成 5 万导入、分页、搜索、快照与导出通过 |
| ubuntu-24.04 / edge | failure | 启动时 SUID 沙箱组件配置错误，未加载扩展（环境限制，不是扩展断言失败） |
| macos-15-intel / chrome | success | Intel Mac Chrome 158 合成 5 万及快照通过 |
| macos-15-intel / edge | success | Intel Mac Edge 158/159 合成 5 万及快照通过 |
| macos-15 / chrome | failure | Apple 芯片 Chrome 158：1 万及快照通过；5 万在导入前被测试脚本的空闲内存保护（可用内存 <1.6 GiB）跳过 |
| macos-15 / edge | failure | Apple 芯片 Edge 159：1 万及快照通过；5 万被同一内存保护跳过 |

- 上述 `low_memory` 跳过不能证明优化后的内存上限，也不能计为 5 万通过；测试未关闭浏览器沙箱。云端 heap 是测试末尾读数，不能当作导入峰值；本地峰值来自外部采样，不含进程总内存。
- Intel Mac 本轮精确搜索和翻页耗时高于上一轮（不同机器/负载/浏览器版本会影响结果），需同环境重复验证，不能仅凭单轮数据断言退化。
- Firefox 未跑大规模压力脚本；仅做功能与临时 XPI 回归。

## 本地验证 / Local verification

本版在独立干净克隆中（从远端 `main` 4487edf 出发）验证；源码只含一个公开安全提交，测试均用合成数据：

| 验收项 Item | 命令/方式 | 结果 Result |
|---|---|---|
| Python 全量测试 | 干净克隆 `uv sync --offline --locked`；`uv run --offline --locked pytest -q -p no:cacheprovider` | **265 passed**，0 失败 |
| Node 静态/模型/UI 测试 | `node --test browser-tests/model.mjs browser-tests/ui.mjs` | **20 passed**，0 失败 |
| Chromium 源码回归（合成） | `node browser-tests/check.mjs <Chrome>` 与 `<Edge>` | Chrome 159.0.8154.59 与 Edge 159.0.4402.55 均通过：六语言双向同步、重启持久化、清空取消/二次确认、DOM 合成测试、D2 往返去重、D4 本地化错误、D5 窄屏布局、IMPORT140 跨批重复/回滚/并发/计数、PERF130 分页与 format 2 无损 |
| 扩展包构建 | `uv run --offline --locked python tools/package.py` | 生成 Chromium 1.4.0 ZIP 与 Firefox 1.4.0 XPI，各 13 文件（12 个运行文件 + LICENSE）并整包自检通过 |
| 扩展包内容/权限 | Python `zipfile` 逐文件与 `extension/` 对比，读取 `manifest.json` | Chromium 12 个运行文件与源码逐字节一致；Firefox 仅 `manifest.json` 适配 `options_ui`、固定 Gecko ID、`strict_min_version: 140.0`、`data_collection_permissions: none`；权限均仅 `activeTab` + `scripting`，无 `host_permissions`/`background`/`content_scripts`，CSP `connect-src 'none'` |
| Chromium 发布包独立验证 | 解压到仓库外临时目录，`node browser-tests/package-check.mjs <Chrome/Edge> <dir>` | Chrome 与 Edge 均输出 `package check ok ... 1.4.0 works 4 languages 6`：4 部合成作品导入去重、六语言、完整性筛选、JSON/CSV、二次确认清空、重启保留 |
| 独立导入回归 | 发布前独立合成导入回归脚本指向解压后的 1.4.0 包 | **6/6 通过**：importFile Blob（含 BOM 等价去重与损坏 JSON 拒绝）、1200 记录重复与等价重导、近末尾非法记录零部分写入、并发重叠保存（190 作品/300 快照）、1.0 detail 标记与 1.1 备份恢复逐值一致、IDB put 第 50 次注入异常整批回滚并恢复 |
| Firefox 临时 XPI | 分支已验证记录（未签名临时 XPI，Selenium 4.55.0/geckodriver 0.37.1） | 功能回归通过（弹窗、管理页、DOM、存储、六语言、导出、删除、1024 条回滚/跨批去重）；本版重建 XPI 已核对清单与文件；未跑大规模性能，未验证正式签名/重启保留 |
| Python wheel 内容 | `uv build --offline --wheel` 后检查 `dist/ao3_metadata_extractor-1.2.2-py3-none-any.whl` | `zipfile` 完整性通过；17 个 `ao3meta/*.py` 模块与 `src/ao3meta` 逐字节一致；`METADATA` 为 `Version: 1.2.2`；包含 MIT LICENSE |
| Python wheel 独立安装 | 全新临时虚拟环境 `uv pip install --offline <wheel>`；`python -m ao3meta --help`、单文件与 `--bundle` | 安装版本 1.2.2 且导入位置在临时 venv；单文件输出 1 记录；`--bundle` 生成 5 个文件，`exchange.json` 为 `schema_version: "1.1"`、27 字段、2 快照 |
| Windows 合成性能证据 | 发布前开发验证的本地合成性能记录 | 5 万首次导入中位数 Chrome 8897→6086 ms、采样 JS 堆峰值 161.2→35.9 MiB；Edge 9857→6566 ms、161.3→35.9 MiB；100 作品×100 轮 exact/time/hits/detail 回导逐值一致；堆采样不代表进程总内存 |
| 干净源码 ZIP | 版本化源码 `git archive` 生成并解压检查 | 见发布验收报告/`SHA256SUMS`；不含 `.git`、内部协作文档、配额工具、日志、机器路径或真实样本；内容扫描 0 敏感命中 |

## 跨平台说明 / Cross-platform notes

- **浏览器扩展**是纯 WebExtension MV3，无原生依赖、无后台或消息依赖；Chromium 使用 `chrome` 回调 API、Firefox 使用 `browser` Promise API，由 `extension/api.js` 适配。Firefox 清单单独适配，其余扩展源码文件相同。
- **扩展存储与批量导入边界**：IndexedDB 使用 format 2 紧凑无损存储；1.3.0 及更早版本不能直接读取 format 2，降级前必须导出完整 JSON 备份并在独立配置用完整 Exchange 备份恢复。导入按 512 条分批但共享同一事务，整批回滚；仍会一次性读取并解析整份 JSON，不计为无限流式导入。
- **Python** 核心与扩展支持跨平台运行；Windows 双击启动器使用 CMD，macOS/Linux 使用终端命令。Python 1.2.2 的修复只影响快照合并时间的比较，Exchange 仍为 1.1。
- **CI 边界**：仅合成数据与临时隔离浏览器配置；不上传源代码/内部文件，仅保留构建的扩展 ZIP/XPI 14 天；不接触真实样本、不推送、不发布、无 secrets、权限最小化 `contents: read`。CI 依赖 runner 预装/联网环境；本地只验证脚本与 Windows 流程。

## 安全与隐私核对 / Security & privacy checks

- 发布源从公开仓库 `main` 的 `4487edf` 干净克隆出发，仅应用已审核的公开源码差异并新增一个使用公开 `yangxiyan77-ops <240848570+yangxiyan77-ops@users.noreply.github.com>` 身份的提交；原私有提交身份、压力测试分支与内部记录未进入公开副本。
- 对公开源码树/源码 ZIP 扫描：密钥/凭据/Token/密码/Cookie 模式 0、内部协作文档/配额工具/机器路径/真实数据 0；仅保留产品包名、合成测试路径与必要通用命令说明。
- 扩展权限只读自 `manifest.json`：`activeTab` + `scripting`；CSP `connect-src 'none'`；无外部 URL 资源、无第三方字体/图片/图标库。
- 原协作库、旧发布包与旧分支原样保留，未推送协作库。

## 未执行 / 未验证 Unverified

- macOS 和 Linux 个人设备上的手动安装及日常浏览器操作；其他 Linux 发行版与 Linux Edge。
- Apple 芯片 Mac 的 5 万条压力测试（被测试脚本空闲内存保护跳过）；Firefox 大规模性能测试。
- Firefox 正式签名/AMO 发布/重启保留/真实 activeTab 授权/系统下载落盘。
- 真实登录线上作品页、真实搜索结果页、真实具名合集页、真实 EPUB 浏览器页；Python `--online` 真实线上作品（`robots.txt` 旧测 403）。
- 六种界面语言母语人工审校。
