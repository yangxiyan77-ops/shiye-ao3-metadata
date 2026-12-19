# 已知限制与未验证项 / Known Limitations & Unverified Items

本文档对应 Shiye v1.4.1（扩展 1.4.1，Python 1.2.2，Exchange 1.1）。请与 [COMPATIBILITY_REPORT.md](COMPATIBILITY_REPORT.md) 一并阅读。

## 未发布分支 / Unreleased changes

当前分支只在用户发起导入时启动本地专用线程。2 MiB 及以上按两遍读取，批次按完整记录切分，单个超大快照仍须完整解析。内存还受外层属性、索引、同一作品的长历史、管理页列表及完整导出的影响。大型文件第一次导入可能略慢。下文有关整份文件解析的描述对应已发布 v1.4.1。

Large imports now use two passes in a local worker. Batch boundaries never split a record. Huge individual snapshots, envelope properties, indexes, long histories, list data and full exports can still consume substantial memory. First imports can take longer. The whole-file parsing notes below refer to the published release.

## 1. 真实样本与页面覆盖 / Real samples & page coverage

- 真实离线样本仅限此前授权目录中的 **1 份官方下载版 HTML** 与 **2 页真实 Fandom 列表**（共 40 卡片，离线只读）；搜索结果页、详情页、EPUB、具名合集与非空互动数的正例主要依赖**合成数据**。
- 扩展浏览器验收使用授权离线元数据 DOM 或合成数据；**未验证真实登录线上页面、线上实时工具栏点击、真实 activeTab 授权流程、系统下载落盘**。
- 未验证真实具名合集页面、真实搜索首页/尾页/折叠标签、真实多作者 EPUB 或真实明确完结日期页面；覆盖率与合并规则不能替代真实准确率。
- Python 的 `--online` 仅用模拟响应测试；测试环境读取 AO3 `robots.txt` 得到 HTTP 403，未请求真实作品；未做线上兼容性验证。
- HTML/EPUB 只读有界前缀（HTML 2 MiB、EPUB 512 KiB），读取缓冲区可能短暂跨过边界但会截断；不提取章节正文。EPUB OPF 仅支持已验证日期格式，其他变体可能不识别。

## 2. 平台与浏览器 / Platforms & browsers

- **Windows 11 x64** 本地实际运行验证：Chrome 159.0.8154.59、Edge 159.0.4402.55、Firefox 159.0（本地 Playwright 缓存构建，未签名临时 XPI）。Windows 本机合成 5 万作品导入在 Chrome 与 Edge 均通过；Firefox 仅做功能回归，未跑大规模性能脚本。
- **跨平台压力与集成复测**（[GitHub Actions 运行 50209715815](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/actions/runs/50209715815)，测试分支 `ci/perf-77807d4`，对应 v1.4.0，v1.4.1 仅调整布局及版本号）**整体非全绿，用户已知限制并授权发布**：
  - Ubuntu Chrome（159.0.8154.58）合成 5 万条导入、列表与快照通过；Ubuntu Edge 因 SUID 沙箱启动错误未能加载扩展，Linux Edge 未验证。
  - macOS 15.8.3 Intel：Chrome/Edge 合成 5 万条与 `100 作品 × 100 轮` 快照场景通过；本轮 Intel 精确搜索与翻页观测耗时高于上一轮，需同环境重复确认，不能据此断言普遍退化。
  - macOS 15.8.3 Apple 芯片（arm64）：Chrome/Edge 合成 1 万条与快照场景通过；5 万条在导入前被测试脚本的空闲内存保护（可用内存低于 1.6 GiB 时跳过）拦截，因此 5 万条未完成、对应云端任务显示失败，不能当作通过或优化后内存上限结论。
  - Firefox 未跑 5 万/大规模压力脚本。
- **其他平台**：macOS/Linux 仅云端自动化与合成数据结果，个人设备、图形界面手动安装、其他 Linux 发行版仍待验证。
- **Firefox**：仅临时未签名 XPI 测试通过；未验证 Mozilla 正式签名、AMO 发布、重启后临时附加组件保留（重启会移除）、真实工具栏点击、系统下载落盘。正式分发需 Mozilla 签名。
- **Safari、iOS、Android 及移动端** 本轮不支持。
- 扩展界面六种语言未经母语人工审校；管理页扩展名称/描述由浏览器固定显示。

## 3. 扩展行为边界 / Extension boundaries

- 只处理 `https://archiveofourown.org` 公开作品详情、同人圈列表与作品搜索结果公开路由；登录、验证/挑战、访问限制、年龄确认、验证码或结构不符页面返回“不支持当前页面”。
- **不自动翻页、不自动访问链接、无后台脚本、无全站 host permissions、无 content scripts、无网络请求/遥测/云同步**；用户需手动换页并再次点击采集。
- 仅保存 27 个元数据字段；不保存章节正文、原始页面 HTML、Notes、图片或账号 Cookie。
- 列表摘要或标签可能被站点截断/折叠；缺失字段为 `null`，不代表源站一定没有该数据；“待采集详情/缺合集名称/缺发布日期”仅表示当前保存快照没有对应信息。
- 已保存详情/旧版快照的合集状态区分“未检查”与“快照未提供”；旧客户端不保证打开新版 Exchange 1.1 备份。
- 数据保存在当前浏览器配置的 IndexedDB；更换配置文件、卸载或移动扩展目录可能使原数据不可用。**升级/重启/卸载前请导出 JSON 备份**。
- 管理页每页显示 100 条以限制 DOM；表头全选覆盖当前筛选集全部记录（跨页），页面显示选择范围与数量提示，删除确认框汇总全部已选记录数量。筛选/搜索变更回到第一页，删除后当前页夹紧到有效范围；筛选导出包含整个筛选集。
- IndexedDB 采用 format 2 紧凑无损存储（同作品重复观测共享未变化内容，独立保留来源、原始时间、互动变化与详情补全）。**1.3.0 及更早扩展不能直接读取 format 2**；升级或降级前请先导出完整 JSON 备份（清空筛选后导出整个库，CSV 不能用于恢复），并在独立浏览器配置中用完整 Exchange 备份恢复，禁止直接覆盖后继续使用原库。
- 1.4.0 批量导入按 512 条分批但共享一个 IDB 读写事务，校验或写入失败整批回滚，不保留部分写入；但仍会一次性读取并解析整份 JSON，超大数据文件、单作品超长历史与低内存设备仍可能受限，不是无限流式导入，也没有提升或移除内存保护阈值。
- 管理页“全选”作用于当前筛选集全部记录（可跨页），筛选/搜索变更会重置第一页，删除会夹紧到有效页；筛选导出为整个筛选集，不只是当前页。升级前导出完整库请先清空筛选。
- 性能实测为合成数据、单机或隔离云端测量，不代表所有设备、浏览器或真实数据规模的容量保证；堆采样不包含浏览器进程总内存，超大数据量导入/导出仍受浏览器内存与 IndexedDB 限制。v1.4.0 的 Windows 与跨平台实测数字和未完成项见 COMPATIBILITY_REPORT.md 与发布说明。

## 4. Python 工具边界 / Python boundaries

- 主要识别 UTF-8 与英文界面标签；元数据值可为多语言；本地化界面标签或其他 HTML/EPUB 变体可能不识别。
- 批量去重使用内存，面向个人规模；大文件夹可能占用较多内存。
- 仅按可信 `work_id` 合并；无可靠 ID 的单篇留在主表但不进入 Exchange 可交换集合；跨格式冲突按既有优先级与文件修改时间近似判断，修改时间可能随复制改变。Python 1.2.2 合并快照时按 UTC 瞬间比较 `extracted_at`（覆盖同秒 `Z` 与毫秒/`+00:00` 写法），保留胜出的原始时间字符串；Exchange 仍为 1.1。
- 默认完全离线；`--online` 仅单个公开链接，受 `robots.txt`、限速（≥15 秒）、超时（12 秒）与冷却（≥900 秒，遵守较长的 `Retry-After`）约束，无登录/Cookie/重定向/自动重试；不用于批量抓取。
- 非 `--force` 新输出在部分不支持硬链接的文件系统可能失败（旧已知备注）；请使用支持硬链接的本地磁盘或确认后使用 `--force`。
- 诊断/终端日志可能含文件/卡片序号或用户本地路径片段；分享前请检查并脱敏。

## 5. 发布与合规 / Release & compliance

- [MIT](LICENSE) 适用于软件。作品和第三方内容的权利归各自权利人。
- 仅提供 GitHub 下载包。Firefox XPI 未签名，仅支持临时加载。
- 本项目与 AO3/OTW 无隶属关系；请遵守 AO3 条款、自动化访问 FAQ 与当地法律；不要用于绕过访问控制、批量抓取、违规商业生成式 AI 训练或付费分发。

## 6. 截图与测试证据 / Screenshots & evidence

- README 截图来自隔离 Chrome 真实渲染的合成数据；弹窗截图的页面识别/采集结果通过隔离测试桥接返回合成记录，界面与扩展代码真实运行，未访问线上 AO3。未使用或伪造真实作品/真实用户数据截图。
- 更详细的实测结果与未验证项见 [COMPATIBILITY_REPORT.md](COMPATIBILITY_REPORT.md)；本轮本地脱敏验收报告位于发布目录旁（仓库外）。
