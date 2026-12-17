# 兼容性报告 / Compatibility Report — Shiye v1.3.0

**验收环境**：Windows 11 x64 本机；Python 3.14.8（wheel 要求 ≥3.11）；Node.js 24.21.0；uv 0.12.22；Chrome 159.0.8154.59；Edge 159.0.4402.55；Firefox 159.0（本地 Playwright 缓存构建）；Selenium 4.55.0；geckodriver 0.37.1；web-ext 10.10.0。所有测试使用临时隔离配置与合成/授权离线数据，不访问线上 AO3，不操作用户日常浏览器配置。

## 矩阵 / Matrix

| 平台 Platform | Chrome | Edge | Firefox 桌面 | 验证方式 Verification |
|---|---|---|---|---|
| Windows 11 x64 | 159.0.8154.59 ✅ | 159.0.4402.55 ✅ | 159.0 ✅（未签名临时 XPI） | 实际隔离运行验证（本轮） |
| macOS | 未运行 | 未运行 | 未运行 | 仅共享源码静态检查 + CI 工作流准备 |
| Linux | 未运行 | 不支持/未计划 | 未运行 | 仅共享源码静态检查 + CI 工作流准备 |
| Safari / 移动端 | 不支持 | — | — | 本轮不支持 |

## 实际本地结果 / Actual local results

| 验收项 Item | 命令/方式 | 结果 Result |
|---|---|---|
| Python 全量测试（内部历史仓库） | `uv run --offline --locked pytest -q` | **265 passed, 28 subtests passed**，0 失败（含内部配额工具测试） |
| 干净公开源码树测试 | 在临时全新副本中运行 `pytest -q -p no:cacheprovider`、`node --test browser-tests/model.mjs browser-tests/ui.mjs`、`python tools/package.py` | **256 passed**（配额工具与历史升级脚本按安全白名单排除）；Node **17 passed**；扩展打包 1.3.0 校验通过 |
| Node 静态/模型测试 | `node --test browser-tests/model.mjs browser-tests/ui.mjs` | **17 passed**，0 失败 |
| Chromium 源码回归（合成） | `node browser-tests/check.mjs <Chrome/Edge>` | Chrome 与 Edge 均通过：六语言双向同步、重启持久化、清空取消/二次确认、DOM 合成测试、预览/提取一致 |
| Chromium 发布包独立验证 | 从 `shiye-1.3.0-chromium.zip` 解压到项目外全新临时目录，使用临时复制的 node-only 检查脚本（无 Python/本地服务器/外部网络） | Chrome 与 Edge 均通过：12 文件扩展加载、4 部合成作品导入去重、6 语言、完整性筛选（待采集/有合集）、JSON/CSV、二次确认清空、重启后语言与数据保留 |
| Firefox 临时 XPI 验证 | 从发布 XPI 复制到临时路径，Selenium 4.55.0 + geckodriver 0.37.1 + 独立临时配置，`uv run --offline --with selenium==4.55.0 python browser-tests/firefox.py <xpi>` | 通过：弹窗、管理页、DOM 合成测试、存储、六语言、导出、删除 |
| web-ext lint | web-ext 10.10.0 `lint --source-dir dist/firefox` | **0 errors, 0 notices, 1 warning**：`KEY_FIREFOX_ANDROID_UNSUPPORTED_BY_MIN_VERSION`（Android 最低版本提示，桌面 Firefox 140+ 目标不受影响） |
| 原地升级 | Chrome 中 v1.0.0 / 1.0.1 / 1.1.0 / 1.2.0 → 1.3.0 | **4/4 通过**：扩展 ID、原 IndexedDB、旧快照/字段、captured_at、语言偏好保留；详情补全、完整性筛选、JSON/CSV 与 Python 往返一致 |
| Python wheel 内容 | 对比 `dist/ao3_metadata_extractor-1.2.0-py3-none-any.whl` 与 `src/ao3meta/*.py` | 17 个模块名称集合一致、逐字节差异 **0**；版本 **1.2.0** |
| Python wheel 独立安装 | 临时全新虚拟环境（`uv venv --offline` + `uv pip install --offline` wheel），从项目外临时工作目录运行 | 安装成功（6 包，离线）；`importlib.metadata` 版本 1.2.0；`ao3meta` 位于虚拟环境；`python -m ao3meta --help`、单文件 JSON、`--bundle` 均退出 0；1 条记录 27 字段；bundle 5 个文件、Exchange 1.1、1 快照 |
| 扩展包内容 | 对比 `dist/chromium.zip`、`dist/firefox.xpi` 与 `extension/` | Chromium ZIP 12 个文件与源码逐字节一致；Firefox XPI 12 个文件仅 `manifest.json` 适配（`options_ui`、Gecko ID、`strict_min_version: 140.0`、`data_collection_permissions: none`）；权限均仅 `activeTab` + `scripting`，无 `host_permissions`/`background`/`content_scripts` |
| 干净源码 ZIP | 从干净无历史公开树打包后解压到临时目录验证 | 见发布验收报告/`SHA256SUMS`；不含 `.git`、内部协作文档、配额工具、日志、机器路径或真实样本；内容扫描 0 敏感命中 |
| GitHub Actions 工作流 | 本地 YAML 结构/命令静态校验 | YAML 可解析、步骤/命令与本地脚本一致；`permissions: contents: read`，无 secrets；上传 `dist/chromium.zip`、`dist/firefox.xpi` 保留 14 天；**云端未执行** |

## 跨平台说明 / Cross-platform notes

- **浏览器扩展**是纯 WebExtension MV3，无原生依赖、无后台或消息依赖；Chromium 使用 `chrome` 回调 API、Firefox 使用 `browser` Promise API，由扩展内 API 适配层处理（`extension/api.js`）。Firefox 清单单独适配，源码其余 11 个文件完全相同。
- **Python 工具**纯 Python（依赖 beautifulsoup4/defusedxml/protego），路径与文件管理器调用含平台分支；`.cmd` 启动器仅 Windows，macOS/Linux 使用终端命令。已在 Windows 实际验证；CI 工作流覆盖 Ubuntu/Windows/macOS 的安装、测试、打包、web-ext lint 与浏览器集成（Chrome/Firefox，macOS/Windows 可选 Edge），但云端尚未执行。
- **CI 边界**：仅合成数据与临时隔离浏览器配置；不上传源代码/内部文件，仅保留构建的扩展 ZIP/XPI 14 天；不接触真实样本、不推送、不发布、无 secrets、权限最小化 `contents: read`。工作流依赖 GitHub runner 预装 Chrome/Firefox 与联网安装锁定依赖/Selenium/web-ext；本地只能验证脚本与单 OS 流程。

## 安全与隐私核对 / Security & privacy checks

- 对发布源码树/源码 ZIP 扫描：密钥/凭据/Token/密码/Cookie 模式 **0**、个人邮箱 **0**、机器路径 **0**、内部协作标识/内部文档 **0**；仅保留产品包名与必要通用命令说明。
- 扩展权限只读自 `manifest.json`：`activeTab` + `scripting`；CSP `connect-src 'none'`；扩展无外部 URL 资源、无第三方字体/图片/图标库（System font stack + 内联 SVG）。
- 原内部仓库与旧源码 ZIP 的私有路径/内部协作文档风险已确认保留在原位（未删除、未改历史），**不得直接公开**；公开只使用本次干净无历史副本。

## 未执行 / 未验证 Unverified

- 云端 GitHub Actions 三 OS 实际运行；macOS/Linux 本地真实运行。
- Firefox 正式签名/AMO 发布/重启保留/真实 activeTab 授权/系统下载落盘。
- 真实登录线上作品页、真实搜索结果页、真实具名合集页、真实 EPUB 浏览器页；Python `--online` 真实线上作品（`robots.txt` 旧测 403）。
- 六种界面语言母语人工审校。
