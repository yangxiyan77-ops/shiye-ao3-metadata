# 许可证与第三方声明 / License & Third-Party Notices

## 本项目许可证状态 / Project license status

Copyright (c) 2026 yangxiyan77-ops

本项目代码采用 [MIT](LICENSE)。第三方组件沿用各自的许可证。

Shiye is licensed under [MIT](LICENSE). Third-party components retain their own licenses.

## 本项目代码与打包资源 / Project code and bundled assets

- 扩展与 Python 源码为本项目原创实现；扩展 `extension/` 目录仅含本项目的源码文件（JS/CSS/HTML/JSON），**没有第三方字体文件、图片、代码库或远程资源**。
- `extension/ui.css` 使用系统字体栈（`--font-sans` / `--font-serif` / `--font-mono`），无 `@font-face`、无 `url()` 外部资源；图标均为 `popup.html` / `manage.html` 内联 SVG 路径。
- 测试材料 `examples/synthetic.*`、`shared/example.json`、`shared/list.html`、`shared/detail.html` 与 `browser-tests/synthetic.mjs` 均为合成数据，不包含真实 AO3 作品或第三方版权文本。
- 扩展无外部 URL 依赖（除代码中的 `https://archiveofourown.org` 路由校验字符串）；Python 默认离线。

## Python 依赖（随 wheel 安装时由用户环境获取）/ Python dependencies

版本与解析记录来自本仓库 `uv.lock`；许可元数据来自本机安装包的 `.dist-info/METADATA`（`License-Expression` / `License` / Classifier）。

| 组件 Package | 锁定版本 Version | 用途 Usage | 许可证 License | 本地证据 Evidence |
|---|---|---|---|---|
| beautifulsoup4 | 4.15.0 | 运行时 HTML 解析 | MIT | METADATA `License: MIT License` + Classifier |
| soupsieve | 4.1.5（Python ≥3.11.5）；2.10（Python <3.11.5） | 运行时（beautifulsoup4 依赖） | MIT | METADATA `License-Expression: MIT`（4.1.5）；上游 MIT（2.10） |
| typing-extensions | 4.16.0 | 运行时（beautifulsoup4 依赖） | PSF-2.0 | METADATA `License-Expression: PSF-2.0` |
| defusedxml | 0.7.1 | 运行时 XML 安全解析 | PSFL（Python Software Foundation License） | METADATA `License: PSFL` + Classifier |
| protego | 0.7.0 | 运行时 `robots.txt` 解析（仅 `--online`） | BSD-3-Clause | METADATA `License-Expression: BSD-3-Clause` |
| pytest | 9.2.0 | 开发/测试 | MIT | METADATA `License-Expression: MIT` |
| iniconfig | 2.3.1 | 测试（pytest 依赖） | MIT | METADATA `License-Expression: MIT` |
| packaging | 26.4 | 测试（pytest 依赖） | Apache-2.0 OR BSD-2-Clause | METADATA `License-Expression: Apache-2.0 OR BSD-2-Clause` |
| pluggy | 1.7.0 | 测试（pytest 依赖） | MIT | METADATA `License: MIT` + Classifier |
| Pygments | 2.21.0 | 测试（pytest 依赖） | BSD-2-Clause | METADATA `License-Expression: BSD-2-Clause` |
| colorama | 0.4.6 | 测试（pytest Windows 依赖） | BSD | METADATA `License-File` + Classifier `BSD License` |
| setuptools | 84.2.1 | 构建后端（构建时） | MIT | 构建缓存 METADATA `License-Expression: MIT` |

说明：wheel 只打包本项目 `ao3meta` 模块，不把上述第三方依赖源码打包进 wheel；用户安装时按各自许可证使用 PyPI 依赖。源码 ZIP 包含 `uv.lock` 与构建配置，不包含第三方源码。

## 仅用于测试/CI 的工具（不随发布包分发）/ Test/CI-only tools (not redistributed)

| 工具 Tool | 版本 Version | 许可证 License | 证据/说明 Evidence/Notes |
|---|---|---|---|
| Selenium（Python） | 4.55.0 | Apache-2.0 | 本地缓存 METADATA `License: Apache-2.0`；仅 Firefox 临时 XPI 测试 |
| geckodriver | 0.37.1 | MPL-2.0（Mozilla） | 本地 `geckodriver --version`；仅测试桥接，不随扩展分发 |
| Mozilla Firefox | 159.0（本地 Playwright 缓存构建） | MPL-2.0 | 本地 `--version`；仅测试浏览器，不随包分发 |
| web-ext | 10.10.0 | MPL-2.0 | 本地 `node_modules/web-ext/package.json` `license: MPL-2.0`；仅 CI/本地 lint |
| Node.js | 24.21.0 | MIT | 测试与构建工具链 |
| uv | 0.12.22 | MIT OR Apache-2.0 | Python 环境/构建工具，不随包分发 |
| GitHub Actions: actions/checkout@v4、actions/setup-python@v5、actions/setup-node@v4、actions/upload-artifact@v4、astral-sh/setup-uv@v5 | workflow 引用 | 各自上游开源许可（以官方仓库为准） | 仅公开 CI 工作流运行时使用；不随发布包分发，不在工作流中使用 secrets 或写权限 |

## 第三方许可获取建议 / Distribution checklist

1. 发布源码和安装包时附上项目的 MIT 许可证全文与版权声明。
2. 若以源码/二进制形式**捆绑**任何第三方组件（当前未捆绑），需随附其许可证全文与版权声明；通过包管理器安装依赖时仍建议在 README 保留依赖与许可证清单。
3. CI 使用的 Actions / npm / Selenium 等工具在各自环境中获取，按各自条款使用；不要在公开 CI 中使用真实作品、内部文档或用户数据。
4. 本文件所列许可证信息来自本机安装元数据与公开上游信息；发布前建议由权利人对最终许可证文本与依赖清单做一次确认。

## 相关文件 / Related documents

[README](README.md) · [PRIVACY](PRIVACY.md) · [CHANGELOG](CHANGELOG.md) · [RELEASE_NOTES](RELEASE_NOTES.md) · [COMPATIBILITY_REPORT](COMPATIBILITY_REPORT.md)
