# 拾页 · Shiye — AO3 Metadata v1.4.0

本地提取 AO3 元数据，支持 27 个字段、六种界面语言、JSON/CSV 导出以及浏览器与 Python 双向交换。无需本地服务器。非 AO3 或 OTW 官方产品。

Extract metadata from the current page or authorized offline files. Exchange 1.1 preserves 27 fields across the browser and Python tools. No local server required. This project is independent of AO3 and OTW.

## 下载与升级 / Downloads

- **Chrome / Edge** · `shiye-1.4.0-chromium.zip` — 解压后加载文件夹。更新前先导出完整 JSON 备份，覆盖原目录后重新加载。Back up the full JSON library first, then reload the unpacked extension in the same directory.
- **Firefox 140+** · `shiye-1.4.0-firefox-test.xpi` — **未签名测试包，仅供独立配置临时加载**，重启后会被移除。Unsigned, temporary installation only in a disposable profile; removed on restart. Back up before restarting.
- **Python 3.11+** · `ao3_metadata_extractor-1.2.2-py3-none-any.whl` — 修复同秒毫秒 UTC 时间戳的快照合并比较，保留胜出原始时间字符串；Exchange 保持 1.1。Fixes same-second UTC millisecond comparison when merging snapshots; Exchange stays 1.1.
- **Source** · `shiye-1.4.0-source.zip` — 版本化干净源码、文档和合成测试数据。Versioned clean source, documentation and synthetic tests.
- **SHA256SUMS** · 上述四个附件的 SHA-256 校验值。Checksums for the four files above.

### 升级、备份与回退 / Upgrade, backup & rollback

- **全量 JSON 备份是唯一完整恢复方式**：升级/降级前，在管理页清空搜索、同人圈与完整性筛选并确认总数，再导出 JSON（Exchange 1.1）；CSV 只适合分析，不能用于恢复。管理页表头“全选”覆盖当前筛选集全部记录（可跨页），筛选导出同样包含整个筛选集。
- **format 2 降级限制**：1.4.0 的 IndexedDB 使用 format 2 紧凑无损存储，**1.3.0 及更早扩展不能直接读取 format 2 数据库**。回退时保留旧版包，在独立的浏览器配置/环境加载旧版，再导入之前导出的完整 Exchange 备份恢复；禁止用旧版直接覆盖原加载目录后继续使用原库，也不要让新旧版本同时写入同一配置。
- **Firefox**：当前 XPI 未签名，只能通过 `about:debugging` 临时载入；正式分发需 Mozilla 签名。旧版 26 字段与 Exchange 1.0/1.1 备份继续兼容，旧详情快照按 `legacy_schema: "1.0"` 处理。

## 本版内容 / Highlights

- **管理页分页与搜索**：每页 100 条、六语言页码与前后页；搜索/同人圈/完整性筛选变更回到第一页，删除后夹紧有效页；跨页勾选保留，表头全选明确作用于整个筛选集；搜索缓存正确失效。
- **format 2 紧凑无损存储**：同作品重复观测共享未变化内容，独立保留来源、原始采集/提取时间、旧模式标记、互动变化与详情补全；重复等价快照不写入，导出仍为完整 Exchange 1.1，清库回导逐值一致。
- **批量导入优化**：每批至多 512 条但共享同一读写事务，校验或写入失败整批回滚，无部分写入；并发重叠保存、1000+ 记录重复与近末尾错误回归通过。Windows 合成 5 万作品首次导入中位数 Chrome 8897→6086 ms、采样 JS 堆峰值 161.2→35.9 MiB；Edge 9857→6566 ms、161.3→35.9 MiB。仍一次性读取解析整份 JSON，超大文件、超长作品史与低内存设备可能受限。
- **Python 1.2.2**：按 UTC 瞬间比较 `extracted_at`，修复同秒 `Z` 与毫秒/`+00:00` 写法导致的合并偏差，保留原字符串；Exchange 保持 1.1（27 字段，兼容 1.0）。
- **界面健壮性**：380px 窄屏与 100/125/150% 缩放、六种界面语言下无横向溢出或按钮文字裁切；损坏 JSON 导入错误使用本地化静态文案。

## 验证与已知限制 / Verification & limitations

**Windows 本地验证**：Python 265 passed、Node 20 passed；Chrome 159.0.8154.59 与 Edge 159.0.4402.55 隔离配置集成、分页/搜索/跨页选择、format 2 无损、批量导入回滚/并发、发布包独立检查与 Python wheel 1.2.2 干净安装通过；Firefox 159 未签名临时 XPI 功能回归通过（未跑大规模性能）；`tools/package.py` 与 web-ext lint（0 错误、1 个 Android 最低版本提示）通过。

**跨平台压力复测**（[GitHub Actions 50209715815](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/actions/runs/50209715815)，测试分支 `ci/perf-77807d4`，扩展源码与发布版本一致）**整体非全绿，用户已知限制并明确授权发布**：

- **Ubuntu Chrome**：合成 5 万作品导入、分页、搜索、快照与导出通过。
- **Intel Mac Chrome / Edge**：合成 5 万作品与 `100 作品 × 100 轮` 快照场景通过；本轮 Intel 精确搜索/翻页耗时高于上一轮，需同环境复核，不能据此断言普遍退化。
- **Apple 芯片 Mac Chrome / Edge**：合成 1 万作品与快照场景通过；5 万条在导入前被测试脚本空闲内存保护（可用内存低于 1.6 GiB）跳过，对应任务失败，不能当作 5 万条通过或优化后内存上限结论。
- **Ubuntu Edge**：因 SUID 沙箱启动错误未能加载扩展，Linux Edge 未验证。
- **Firefox**：未跑大规模压力脚本。
- 合成与隔离环境结果不代表所有设备、真实数据规模或浏览器环境的容量保证；真实样本仍仅覆盖 1 份授权下载版 HTML 与 2 页 Fandom 列表，未验证真实登录线上页面、真实搜索页、真实 EPUB、具名合集真实页；macOS/Linux 个人设备手动安装、Firefox 正式签名/重启保留/系统下载落盘、六语言母语审校仍未验证。

[安装与升级 / Install & upgrade](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/blob/v1.4.0/INSTALL_UPGRADE.md) · [兼容性报告 / Compatibility report](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/blob/v1.4.0/COMPATIBILITY_REPORT.md) · [已知限制 / Known limitations](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/blob/v1.4.0/KNOWN_LIMITATIONS.md) · [隐私 / Privacy](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/blob/v1.4.0/PRIVACY.md) · [MIT](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/blob/v1.4.0/LICENSE)
