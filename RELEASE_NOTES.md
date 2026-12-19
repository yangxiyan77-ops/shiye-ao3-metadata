# 拾页 · Shiye — AO3 Metadata v1.5.0

1.5.0 改进了大备份导入和重复导入。达到 2 MiB 的备份由本地线程分批处理，管理页按需读取详情。请等导入完成再关闭管理页。27 个字段、六种界面语言、Exchange 1.1 和 Python 1.2.2 保持兼容。

Version 1.5.0 processes backups of 2 MiB or more in batches in a local worker and loads details on demand. Keep the manager open until import finishes. The 27 fields, six languages, Exchange 1.1 and Python 1.2.2 remain compatible.

### 选择下载 / Downloads

- [Chrome / Edge ZIP](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/releases/download/v1.5.0/shiye-1.5.0-chromium.zip) · 解压到固定目录。升级前清空所有筛选并导出完整 JSON，保留浏览器配置和原加载路径，覆盖文件后重新加载。不要先卸载。Back up the unfiltered library as JSON, replace files in the same folder and reload the extension.
- [Firefox XPI](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/releases/download/v1.5.0/shiye-1.5.0-firefox-test.xpi) · **未签名，仅供临时测试，重启会移除。** Unsigned temporary add-on. Use an isolated profile and export before restarting.
- [Python Wheel 1.2.2](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/releases/download/v1.5.0/ao3_metadata_extractor-1.2.2-py3-none-any.whl) · Python 3.11+，已安装 1.2.2 无需重装。No upgrade needed for 1.2.2.
- [完整源码 / Source ZIP](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/releases/download/v1.5.0/shiye-1.5.0-source.zip) · [SHA256SUMS](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/releases/download/v1.5.0/SHA256SUMS)

### 验证范围 / Test scope

Windows 的 Chrome 和 Edge 同路径升级保留了 1,024 部作品、3,072 条历史快照和语言设置。Windows 三种浏览器均测试过 5 万部合成作品。Firefox 只验证了同会话临时升级。完整导出仍可能占用较多内存。

Automated checks covered Chrome, Edge and Firefox on Windows and macOS, plus Chrome and Firefox on Ubuntu. The 50,000-work runs used synthetic data on Windows. Capacity varies. Linux Edge, manual installation on macOS/Linux and signed Firefox upgrades remain unverified.

[安装 / Install](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/blob/v1.5.0/INSTALL_UPGRADE.md) · [兼容性 / Compatibility](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/blob/v1.5.0/COMPATIBILITY_REPORT.md) · [已知限制 / Limitations](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/blob/v1.5.0/KNOWN_LIMITATIONS.md)
