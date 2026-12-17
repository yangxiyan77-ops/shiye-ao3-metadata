# 拾页 · Shiye — AO3 Metadata v1.3.0

本地提取 AO3 元数据，支持 27 个字段、六种界面语言、JSON/CSV 导出以及浏览器与 Python 双向交换。无需本地服务器。非 AO3 或 OTW 官方产品。

Extract metadata from the current page or authorized offline files. Exchange 1.1 preserves 27 fields across the browser and Python tools. No local server required. This project is independent of AO3 and OTW.

## 下载与升级 / Downloads

- **Chrome / Edge** · `shiye-1.3.0-chromium.zip` — 解压后加载文件夹。更新前导出 JSON，覆盖原目录后重新加载。Back up JSON first, then reload the unpacked extension in the same directory.
- **Firefox 140+** · `shiye-1.3.0-firefox-test.xpi` — 未签名，仅供临时加载。Unsigned, temporary installation only. Back up before restarting.
- **Python 3.11+** · `ao3_metadata_extractor-1.2.1-py3-none-any.whl` — 修复同毫秒快照合并往返不一致。Fixes a timestamp precision issue affecting merged engagement counts.
- **Source** · `shiye-1.3.0-source.zip` — 源码、文档和合成测试数据。Source, documentation and synthetic tests.
- **SHA256SUMS** · 上述四个附件的校验值。Checksums for the four files above.

## 验证 / Verification

[GitHub Actions](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/actions/runs/50032676041) · macOS and Windows tested Chrome, Firefox and Edge. Ubuntu tested Chrome and Firefox. These are automated runs using isolated profiles and synthetic pages. Live login, manual installation on macOS/Linux, and signed Firefox distribution remain unverified.

[安装 / Install](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/blob/v1.3.0/INSTALL_UPGRADE.md) · [测试报告 / Test report](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/blob/v1.3.0/COMPATIBILITY_REPORT.md) · [隐私 / Privacy](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/blob/v1.3.0/PRIVACY.md) · [MIT](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/blob/v1.3.0/LICENSE)
