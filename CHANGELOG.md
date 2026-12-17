# 变更日志 / Changelog

本项目遵循语义化版本：浏览器扩展与 Python 工具可独立升级。AO3 Metadata Exchange 当前为 1.1（27 个字段，兼容导入 1.0）。

## 1.3.0 — 2026-12-17 · 桌面跨浏览器兼容与公开发布准备 / Desktop compatibility & release preparation

- 浏览器扩展 1.3.0：统一 WebExtension Promise/`browser` 与 Chromium `chrome` 回调 API 适配，Chromium（Chrome/Edge）与 Firefox 共享同一套扩展源码（12 个文件）。
- Firefox 测试包：`tools/package.py` 从同一审计源生成 Chromium ZIP 与 Firefox 未签名测试 XPI；Firefox 清单使用 `options_ui`、`browser_specific_settings.gecko`（固定 ID、`strict_min_version: 140.0`、`data_collection_permissions: none`）。正式分发仍需 Mozilla 签名。
- 跨平台 CI：新增三 OS（Ubuntu/Windows/macOS）GitHub Actions 工作流，最小权限 `contents: read`、无 secrets、隔离临时配置、仅合成数据，构建并保留扩展产物（上传 `dist/chromium.zip`、`dist/firefox.xpi`，保留 14 天）。
- 发布文档与证据：双语 README（含隔离浏览器真实渲染的合成数据截图）、隐私说明、第三方许可与依赖清单、安装升级指南、已知限制、兼容性报告、发布说明与 SHA256SUMS；干净无历史公开源码树与 ZIP（不含内部协作文档、历史、配额工具、日志或真实样本）。
- 运行时数据契约不变：扩展 1.3.0 仍为 27 字段 / Exchange 1.1 / IndexedDB 结构不变 / 权限仍为 `activeTab` 与 `scripting`；Python 仍为 1.2.0。既有 IndexedDB 与六语言偏好原地保留。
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
