# 拾页 · Shiye — AO3 Metadata v1.4.1

## 管理页窄屏修复 / Toolbar layout fix

修复了窄窗口放大到 150% 时，法语“删除所选”等较长按钮文字超出工具栏的问题。长标签现在可以换行。六种语言均有布局回归测试。

Long button labels such as the French “Delete selected” now wrap within the management toolbar on narrow screens at 150% zoom. All six languages have regression coverage.

### 安装与升级 / Install and upgrade

- **Chrome / Edge** · 下载 `shiye-1.4.1-chromium.zip`。升级前清空筛选并导出全库 JSON 备份，解压覆盖到原加载目录，在扩展管理页点“重新加载”。请勿卸载旧扩展。Back up the full library with filters cleared, extract over the existing folder and reload the extension in place.
- **Firefox 140+** · `shiye-1.4.1-firefox-test.xpi` 仅供临时加载，未签名，重启会移除。Unsigned temporary test build only.
- **Python 1.2.2** · 已安装此版本的用户无需更新。No Python update required.

权限、IndexedDB、27 个字段及 Exchange 1.1 保持不变。No changes to permissions, storage or the exchange format.

[安装指南 / Installation](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/blob/v1.4.1/INSTALL_UPGRADE.md) · [修复分支测试 / Fix verification](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/actions/runs/50259251974) · [已知限制 / Known limitations](https://github.com/yangxiyan77-ops/shiye-ao3-metadata/blob/v1.4.1/KNOWN_LIMITATIONS.md)
