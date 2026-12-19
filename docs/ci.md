# 跨平台兼容性 CI

工作流位于 [.github/workflows/compatibility.yml](../.github/workflows/compatibility.yml)，在 GitHub Actions 的 `ubuntu-latest`、`windows-latest`、`macos-latest` 三个宿主上运行同一套最小权限检查。触发条件为 `push`、`pull_request` 与手动 `workflow_dispatch`。

## 权限与数据边界

- 工作流只声明 `permissions: contents: read`，不写入仓库、不发布、不推送、不创建 release，也不使用额外 secrets。
- `actions/checkout` 设置 `persist-credentials: false`，不把 token 留在工作树 Git 配置中。
- 仅使用合成测试数据（`shared/`、`examples/`、`tests/` 与 `browser-tests/` 夹具）；不接触线上 AO3、不读取用户配置或真实作品文件。
- 浏览器测试只使用临时隔离配置和本地合成页面；依赖旧版本 Git 提交/标签历史的原地升级脚本保留在内部历史仓库，不包含在干净公开源码包中，也不在公开 CI 中运行。旧版升级验收在保留完整历史的本地克隆中单独执行。

## 步骤

三个 OS 使用相同的步骤顺序：

1. 检出代码（`actions/checkout@v4`）。
2. 安装 Python 3.12（`actions/setup-python@v5`，`python-version: '3.12'`）。
3. 安装 uv（`astral-sh/setup-uv@v5`）。
4. `uv sync --locked`：按 `uv.lock` 安装锁定依赖，创建 `.venv`。
5. `uv run pytest -q`：运行 Python 测试。
6. 安装 Node 24（`actions/setup-node@v4`，`node-version: '24'`）。
7. `node --test browser-tests/model.mjs browser-tests/ui.mjs`：运行不依赖浏览器的 Node 静态测试。
8. `uv run python tools/package.py`：校验并生成 `dist/chromium.zip`、`dist/firefox.xpi` 与 `dist/firefox/` 目录。
9. `npx --yes web-ext@10.10.0 lint --source-dir dist/firefox`：对 Firefox 打包目录执行 web-ext lint。
10. 解析已安装浏览器路径，运行 Chrome、Firefox 集成测试；Windows/macOS 在检测到 Edge 时追加 Edge 集成测试。
11. 上传并保留构建产物：`actions/upload-artifact@v4` 仅上传 `dist/chromium.zip` 与 `dist/firefox.xpi`（`if-no-files-found: error`，保留 14 天，名称 `shiye-extension-1.5.0-<os>`）。不上传源代码、内部文件、真实样本或日志。

工作流不安装或升级浏览器，Chrome、Firefox、Edge 均使用 runner 上已安装的浏览器。工作流在公开干净仓库中运行时只接触合成测试数据（`shared/`、`examples/`、`tests/`、`browser-tests/`），不读取任何真实作品样本或用户配置。

## 浏览器集成

| 浏览器 | ubuntu-latest | windows-latest | macos-latest | 调用方式 |
| --- | --- | --- | --- | --- |
| Chrome | 必需 | 必需 | 必需 | `node browser-tests/check.mjs <Chrome 绝对路径>` |
| Firefox | 必需 | 必需 | 必需 | `uv run --with selenium==4.55.0 python browser-tests/firefox.py` |
| Edge | 不运行 | 可用时运行 | 可用时运行 | `node browser-tests/check.mjs <Edge 绝对路径>` |

### Chrome / Edge

- Linux 依次检查 `/usr/bin/google-chrome`、`/usr/bin/google-chrome-stable`、`/opt/google/chrome/google-chrome`，找不到 Chrome 时再尝试常见 Chromium 路径；找不到则报错退出。
- macOS 检查 `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` 与用户目录下的同路径；Edge 检查 `/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge` 与用户目录下的同路径。
- Windows 在 `Program Files`、`Program Files (x86)`、`LOCALAPPDATA` 下查找 `Google\Chrome\Application\chrome.exe` 与 `Microsoft\Edge\Application\msedge.exe`。
- 解析出的绝对路径写入 `CHROME_BIN`、`EDGE_BIN` 环境变量；Chrome 调用只传浏览器绝对路径，不传 samples/out/bundle 等额外参数，脚本自行选择工作树 `.venv` 中的 Python 与合成数据。
- Edge 仅 Windows 与 macOS 尝试；未检测到 `EDGE_BIN` 时打印跳过信息并以 0 退出，不视为失败。

### Firefox

- 三个 OS 统一运行 `uv run --with selenium==4.55.0 python browser-tests/firefox.py`。
- 脚本通过 Selenium Manager 自动选择/准备与已安装 Firefox 匹配的 geckodriver；如需覆盖浏览器路径，可设置可选环境变量 `FIREFOX_BIN=/absolute/path/to/firefox`（本地或特殊 runner 使用）。
- Firefox 集成使用隔离临时配置与合成数据，不访问线上 URL。

## 本地复现

在仓库根目录、完整 Git 克隆（需要旧标签时）中：

```powershell
uv sync --locked
uv run pytest -q
node --test browser-tests/model.mjs browser-tests/ui.mjs
uv run python tools/package.py
npx --yes web-ext@10.10.0 lint --source-dir dist/firefox
node browser-tests/check.mjs "C:/Program Files/Google/Chrome/Application/chrome.exe"
uv run --with selenium==4.55.0 python browser-tests/firefox.py
```

- 本地需 Python 3.12、uv、Node 24 与已安装 Chrome/Firefox；Edge 可选。
- `FIREFOX_BIN` 可指向本机 Firefox 可执行文件；不设置时由 Selenium Manager 自动处理。
- 原地升级验收需要旧版本提交历史，保留为内部历史仓库的本地手动验收，不包含在公开源码包中，也不纳入本工作流。

## 依赖与限制

- 工作流依赖本分支/集成分支提供 `tools/package.py` 与 `browser-tests/firefox.py`，以及 `browser-tests/check.mjs` 对「只传浏览器绝对路径」模式的支持；这些脚本和平台适配不在本文件范围内。
- [v1.4.0 压力/跨平台复测记录](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/actions/runs/50209715815) 使用合成页面与隔离浏览器：Ubuntu Chrome 与 Intel Mac Chrome/Edge 通过 5 万条；Apple 芯片 Mac 两浏览器通过 1 万条和快照场景，5 万条因测试脚本的内存保护前置检查（空闲内存低于 1.6 GiB）跳过并导致对应任务失败；Ubuntu Edge 因沙箱启动错误未加载扩展；Firefox 仅做功能集成，未跑大规模压力。较早的 [v1.3.0 三平台运行记录](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/actions/runs/50032676041) 使用合成页面。Windows 专用启动测试在其他系统上跳过。
- 不在 CI 中运行真实作品样本、历史升级脚本、推送、发布或任何写权限操作；仅上传构建生成的扩展 ZIP/XPI 供下载检查。
- 发布包需保留 [MIT 许可证](../LICENSE) 和版权信息。macOS 必须实际运行并通过 Chrome、Firefox 两项集成测试。

- [v1.4.1 工具栏修复分支验证](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/actions/runs/50259251974) 覆盖三系统布局回归，未重复大规模压力测试。


## v1.5.0

[候选代码验证](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/actions/runs/50479157805) 覆盖 Windows、macOS、Ubuntu。最终 main 提交的运行链接见 [v1.5.0 Release](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/releases/tag/v1.5.0)。这些任务验证功能和打包，不能代替 [Windows 压力测试](../COMPATIBILITY_REPORT.md)。
