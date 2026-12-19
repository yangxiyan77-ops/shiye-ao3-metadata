# 拾页 v1.5.0 · 兼容性报告 / Compatibility report

扩展 1.5.0 · Python 1.2.2 · Exchange 1.1 · 2026-12-19

| 系统 / OS | Chrome | Edge | Firefox |
|---|---|---|---|
| Windows | 159 ✓ | 159 ✓ | 159 / 162 ✓ 临时加载 |
| macOS (CI) | 159 ✓ | 159 ✓ | 162 ✓ 临时加载 |
| Ubuntu (CI) | 159 ✓ | 未验证 / Untested | 162 ✓ 临时加载 |
| Safari / iOS / Android | 不支持 / Unsupported | — | — |

✓ 表示在隔离配置中通过自动化功能检查。macOS 和 Ubuntu 使用云端运行器。Firefox XPI 未签名，只适合临时测试，重启后会移除。

✓ indicates automated checks with synthetic data in isolated browser profiles. macOS and Ubuntu ran in CI. Firefox uses an unsigned, temporary add-on removed on restart. Manual desktop installation on macOS/Linux and Linux Edge remain unverified.

[候选提交 9dff330 的自动化检查](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/actions/runs/50479157805) 用真实浏览器的无头模式、隔离配置及合成页面验证。三系统任务成功，Edge 在 Windows 和 macOS 均实际执行。正式 main 提交的运行链接见 [Release](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/releases/tag/v1.5.0)。以下性能记录来自本机独立测试。

## 回归与升级 / Regression and upgrade

- Windows 本地通过 265 项 Python、25 项 Node 测试。覆盖 HTML、EPUB、列表、搜索、清洗、去重、导出和模拟网络限制。浏览器集成另测管理页筛选、分页、详情、删除、确认清空、失败回滚及历史恢复。
- Chrome 和 Edge 用 v1.4.1 旧包写入 1,024 部合成作品、3,072 个快照。关闭浏览器后同配置、同路径更新，语言、扩展 ID、备份内容不变。各自经 Python 往返，3,072 条快照及 27,648 个 CSV 单元格一致。另测小样本及旧 26 字段格式。
- Firefox 原 XPI 已验证临时加载。脚本使用测试副本添加本地启动页，在同一会话更新 1 部作品的 3 个快照及法语偏好。未测试签名安装或跨重启升级。
- 380 像素窄窗、六种语言、100% / 125% / 150% CSS 缩放下检查弹窗和管理页控件。实际系统缩放和原生工具栏手动操作未覆盖。

## Windows 合成测试 / Synthetic Windows runs

Firefox 159 测试构建。每档使用新配置，首次导入后连续两次重导同一文件。都没有新增重复作品。逐条核对 JSON 的 27 字段、时间、来源和 ID，CSV 核对行数。导出用内存文件计时，未计系统下载。

|作品数 / Works|首次 / First|重导 / Repeat ×2|打开列表 / Open|JSON / CSV|
|---:|---:|---:|---:|---:|
|5,000|0.560 s|0.492 / 0.514 s|286 ms|307 / 156 ms|
|10,000|1.033 s|0.979 / 0.989 s|319 ms|562 / 388 ms|
|50,000|5.429 s|5.301 / 5.059 s|1,317 ms|2,593 / 1,626 ms|

Firefox 测试进程组私有内存每约 0.1 秒采样，5 万条首次和两次重导峰值约 651、664、670 MiB，完整 JSON 导出约 1,191 MiB。Chrome 159、Edge 159 各自 5 万条首次导入约 5.8、6.2 秒，重复导入约 2.6、2.8 秒。合成记录较短。长摘要、密集标签、长历史及硬件差异都会影响表现。

These are individual measurements with short synthetic records, not capacity or speed guarantees. The three Firefox sizes and in-place upgrades were tested on Windows. Browser automation does not establish live AO3 access, native OS zoom, signed Firefox upgrades or manual installation on macOS/Linux. See [known limitations](KNOWN_LIMITATIONS.md).
