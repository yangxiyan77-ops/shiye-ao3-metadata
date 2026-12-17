# 发布说明 / Release Notes — Shiye v1.3.0

**发布日期 / Date**: 2026-12-17
**产品 / Product**: 拾页 · Shiye — AO3 Metadata（浏览器扩展 1.3.0 + Python 工具 1.2.0，Exchange 1.1）
**状态 / Status**: 本地验收完成；**尚未推送、创建公开仓库、上传制品或发布商店**。
**许可证 / License**: 未选定正式 LICENSE，发布前需用户确认（建议 MIT 或 Apache-2.0）。

## 这个版本是什么 / What is in this release

v1.3.0 聚焦**桌面跨浏览器兼容与公开发布准备**，核心功能、27 字段模型、Exchange 1.1、IndexedDB 结构与权限保持不变：

- Chromium（Chrome / Edge）扩展 ZIP 与 Firefox 桌面未签名测试 XPI 来自同一份 12 文件源码。
- 三 OS GitHub Actions 兼容性工作流（Ubuntu / Windows / macOS）已准备并本地校验语法与命令，云端尚未执行。
- 双语 README、真实隔离浏览器截图（合成数据）、隐私说明、第三方许可与证据、安装/升级指南、限制与兼容性报告。
- 干净无历史公开源码 ZIP（不含内部记录、历史、配额工具、日志、机器路径或真实样本）。

## 交付文件 / Package contents

| 文件 File | 说明 Description |
|---|---|
| `shiye-1.3.0-chromium.zip` | Chrome / Edge 桌面 MV3 扩展（根目录含 `manifest.json`，12 个文件） |
| `shiye-1.3.0-firefox-test.xpi` | Firefox 桌面 140+ 未签名测试 XPI（临时载入；正式安装需 Mozilla 签名） |
| `shiye-1.3.0-source.zip` | 干净完整源码树（无 `.git` 历史、无内部协作文档/配额工具/日志/真实样本；含文档、截图、测试、CI 工作流） |
| `ao3_metadata_extractor-1.2.0-py3-none-any.whl` | Python 1.2.0 wheel（与源码逐字节一致；独立虚拟环境离线安装测试通过） |
| `SHA256SUMS` | 上述制品与关键文档的 SHA-256 校验值 |
| `CHANGELOG.md`、`RELEASE_NOTES.md`、`INSTALL_UPGRADE.md`、`KNOWN_LIMITATIONS.md`、`COMPATIBILITY_REPORT.md` | 变更日志、发布说明、安装升级、已知限制、兼容性报告 |

## 本地验收摘要 / Local verification summary

- Python：内部历史仓库全量 `uv run --offline --locked pytest -q` → **265 passed, 28 subtests passed**（含内部配额工具测试）；干净公开源码树（按安全白名单排除配额工具与历史升级脚本）→ **256 passed**，0 失败。
- Node：`node --test browser-tests/model.mjs browser-tests/ui.mjs` → **17 passed**（内部仓库与干净公开源码树均通过）。
- Chromium 解压包（脱离项目路径、Node-only 合成数据检查）：Chrome 159.0.8154.59 与 Edge 159.0.4402.55 均通过（4 部合成作品、6 种语言、完整性筛选、JSON/CSV、二次确认清空、重启持久化）。
- Firefox：159.0（本地 Playwright 缓存构建）通过 Selenium 4.55.0 / geckodriver 0.37.1 临时载入实际测试 XPI，弹窗/管理页/DOM/存储/六语言/导出/删除全部通过。
- 原地升级：Chrome 中 v1.0.0、1.0.1、1.1.0、1.2.0 → 1.3.0 四条路径通过，原 IndexedDB、快照、字段与语言偏好保留，Python 往返一致。
- web-ext 10.10.0 lint：**0 errors, 0 notices, 1 warning**（Firefox for Android 最低版本提示，桌面不受影响）。
- Python 1.2.0 wheel：17 个模块与 `src/ao3meta` 逐字节一致；在临时全新虚拟环境离线安装，版本 1.2.0，CLI `--help`、单文件 JSON 与 `--bundle`（27 字段、Exchange 1.1）通过。
- 扩展 ZIP/XPI：12 个文件与 `extension/` 逐字节一致（Firefox 仅清单适配）；权限仍为 `activeTab` + `scripting`；无 `host_permissions`/`background`/`content_scripts`。

## 未验证 / 未执行 / Not verified here

- macOS、Linux 未在本地实际运行；GitHub Actions 云端三 OS 矩阵未执行（仅本地完成 YAML/命令/单 OS 流程校验）。
- Firefox 未验证正式签名、重启后临时附加组件持久化、线上 activeTab 授权、真实工具栏点击或系统下载落盘。
- 未在真实登录线上页面、真实搜索结果页、真实具名合集页、真实 EPUB 浏览器页验证；真实离线样本仍为 1 份下载版 HTML 与 2 页 Fandom 列表。
- 六种界面语言未经母语人工审校。
- 未创建公开仓库、未推送、未签名、未发布商店、未上传制品。

## 安全与隐私要点 / Security & privacy highlights

- 扩展无网络能力（CSP `connect-src 'none'`）、无后台/全站权限/自动翻页；只在用户点击时解析当前 AO3 公开页面 DOM；不保存正文、原始 HTML 或 Notes。
- 真实样本、内部记录、历史、日志、机器路径与旧源码 ZIP 不进入公开发布包；旧源码 ZIP 含有内部文档/路径，**不得直接公开**（详见验收报告/审计摘要）。
- 发现并隔离的风险：旧版本/历史中包含内部协作标识与机器路径（已在既有审计报告）；本轮通过干净无历史副本解决，未改写历史、未删除原文件。
- 无凭据、密钥、Token、Cookie、个人邮箱或真实作品内容进入发布包；扫描结果见 [COMPATIBILITY_REPORT.md](COMPATIBILITY_REPORT.md) 与本轮本地验收报告。

## 用户需要确认的事项 / User confirmation needed

1. **许可证**：采用 [MIT](LICENSE)，发布时保留其全文与署名。
2. **公开仓库与推送**：确认仓库名（建议 `shiye-ao3-metadata`）、可见性与发布方式；本轮未推送、未创建公开仓库。
3. **Firefox 分发**：如需正式分发，决定是否提交 Mozilla AMO 签名/发布（当前仅未签名测试 XPI）。
4. **CI 云端执行**：确认后在公开 GitHub 仓库运行工作流并核验三 OS 结果；不要上传内部记录或真实样本。
5. **截图与文案**：如需公开使用，请确认截图（合成数据、已脱敏）与中英文文案/译名；六语界面可请母语者审校。
6. **制品上传**：任何 Release 附件/商店上传须另行明确授权；本轮未上传。

## 相关文档 / Related documents

[README](README.md) · [CHANGELOG](CHANGELOG.md) · [INSTALL_UPGRADE](INSTALL_UPGRADE.md) · [KNOWN_LIMITATIONS](KNOWN_LIMITATIONS.md) · [COMPATIBILITY_REPORT](COMPATIBILITY_REPORT.md) · [PRIVACY](PRIVACY.md) · [THIRD_PARTY_NOTICES](THIRD_PARTY_NOTICES.md)
