# 隐私说明 / Privacy Statement

适用范围：拾页 · Shiye — AO3 Metadata **浏览器扩展 1.5.0** 与 **Python 工具 1.2.2**。本工具不是 AO3/OTW 官方产品，与 AO3/OTW 无隶属关系。

## 摘要 / Summary

- 扩展仅在用户点击工具栏按钮后读取**当前 AO3 公开页面**的 DOM，只保存 27 个结构化元数据字段到本机 IndexedDB。没有后台脚本、网络请求、遥测、云同步或第三方上传。
- Python 工具默认**完全离线**，只读本地文件并写本地输出；只有用户显式使用 `--online` 时才访问单个公开作品 URL，并受 `robots.txt`、限速与冷却约束。
- 本地数据与导出的 JSON/CSV 可能包含**作者、摘要、标签**等个人信息或敏感内容；请自行保管，不要公开分享未脱敏备份或日志。
- 本工具不读取账号密码、Cookie、浏览器其他站点数据或无关配置文件。

## 浏览器扩展 / Browser extension

大文件导入线程只在本机处理用户选择的备份，不上传内容。The import worker processes selected backups locally and does not upload their contents.

| 项目 Item | 实际行为 Actual behavior |
|---|---|
| 权限 Permissions | 仅 `activeTab` 与 `scripting`；无 `host_permissions`、`content_scripts`、`background`；CSP `connect-src 'none'`，无外部资源/字体/图片 URL |
| 触发条件 Trigger | 仅用户打开弹窗后；校验当前活动标签为 `https://archiveofourown.org` 公开作品/列表/搜索路由且 `location.href` 未变化 |
| 页面范围 Scope | 公开可见的作品详情、同人圈列表、作品搜索；登录、验证、访问限制、年龄确认、验证码或结构不符页面返回“不支持” |
| 不执行 No actions | 不自动翻页、不访问链接、不登录、不读取或提交 Cookie、不绕过访问限制、不请求网络、不遥测、不云同步 |
| 保存内容 Stored | 仅 27 个元数据字段的项目（含作者与摘要）；不保存章节正文、原始页面 HTML、Notes 或图片 |
| 保存位置 Location | 当前浏览器配置的 IndexedDB 数据库 `ao3-metadata`（作品快照；1.5.0 使用 format 2 紧凑无损格式，旧版扩展不能直接读取）；界面语言偏好存于扩展 `localStorage`；上次解析失败计数存于扩展本地存储，清空作品时重置 |
| 导出 Export | 用户主动导出 JSON（Exchange 1.1 快照备份）或 CSV（当前合并结果）；文件保存在用户设备 |
| 导入 Import | 用户选择的本地 JSON 文件；按作品编号合并快照，不覆盖整条记录 |
| 删除 Deletion | 管理页可删除所选或二次确认清空全部；卸载扩展/更换浏览器配置可能导致原 IndexedDB 不可用 |

**浏览器扩展不向任何服务器发送数据。** 浏览器自身的扩展安装/更新流程由浏览器厂商管理，与本扩展代码无关。

The extension has no network capability configured (`connect-src 'none'`), no background/content scripts or host permissions, and stores metadata only in local IndexedDB. It does not collect analytics, telemetry, cookies, accounts or page HTML.

## Python 工具 / Python tool

| 模式 Mode | 实际行为 Actual behavior |
|---|---|
| 默认离线 Offline default | 只解析用户指定的本地 HTML/EPUB/文件夹/JSON；输出到用户指定目录；只保存白名单元数据字段，不导出章节正文 |
| 本地缓存 Local cache | 仅 `--online` 使用后写入 `~/.cache/ao3meta/metadata.sqlite`：限速状态与公开元数据（含作者、摘要），最长约 24 小时；不保存原始页面。可自行删除该缓存文件 |
| 显式联网 Opt-in online | 仅当用户传入 `--online` 单个标准 HTTPS 公开作品 URL：实时检查 `robots.txt`，无登录/Cookie/重定向/成人确认/自动重试，请求间隔至少 15 秒，套接字超时 12 秒，遇拒绝冷却至少 15 分钟并遵守更长的 `Retry-After` |
| 诊断 Diagnostics | 标准错误输出通常为文件/卡片序号、计数与质量提示；命令行路径、输出目录与终端历史由用户系统管理，可能包含本地路径。分享日志前请检查 |
| 不收集 No collection | 无遥测、无第三方上传、无账号体系、无云端同步 |

Python 工具默认不访问网络；`--online` 仅对单个公开作品生效，不用于批量抓取或绕过限制。若所在环境 `robots.txt` 不可用或禁止访问，工具停止请求。测试环境曾读取 `robots.txt` 得到 HTTP 403，因此未请求真实作品。

## 敏感性、保留与删除 / Sensitivity, retention, deletion

- 本地数据库与备份可能包含作者名、摘要、标签、系列/合集名等；公开分享前请脱敏或删除。
- 扩展数据保留在当前浏览器配置中，直到删除记录、清空全部、卸载扩展或配置文件被移除；界面语言偏好与解析失败计数同样保存在本地。
- 导出文件位于用户选择目录，由用户自行保留/删除；Python `~/.cache/ao3meta/metadata.sqlite` 可手动删除。
- 不要在公开 Issue、日志或截图中粘贴真实作品内容、备份、Cookie、账号、私密参数、令牌或含个人路径的完整日志。

## 合规与使用边界 / Compliance and acceptable use

请仅在当地法律与平台规则允许时处理你有权访问的公开内容，遵守 [AO3 服务条款](https://archiveofourown.org/tos) 与 [自动化访问 FAQ](https://archive.transformativeworks.org/tos_faq?language_id=en)。不要绕过访问控制、批量自动访问、规避限速/robots、违规商用、用于商业生成式 AI 训练或对作品收费的服务。站方可随时限制自动化访问。本工具与 AO3/OTW 无隶属关系，也无官方背书。

Use only permitted public content you are authorized to access and comply with AO3 terms and applicable laws. Do not bypass access controls, scrape at scale, evade robots/throttling, or use the data for prohibited commercial or monetized services.

## 反馈 / Feedback

仓库发布后请通过 Issue 反馈，但不要包含真实作品正文、备份、账号、Cookie、令牌或个人路径。安全问题请先私下联系维护者。

## 相关文件 / Related documents

[README](README.md) · [安装与升级](INSTALL_UPGRADE.md) · [已知限制](KNOWN_LIMITATIONS.md) · [第三方声明](THIRD_PARTY_NOTICES.md)
