// Capture genuine isolated-browser screenshots from synthetic data only. No AO3 navigation.
import {start} from './browser.mjs';
import {writeFileSync, mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {exchange} from './synthetic.mjs';

const [exe, extensionDir = 'extension', outDir = 'docs/screenshots'] = process.argv.slice(2);
if (!exe) throw Error('usage: node browser-tests/screenshots.mjs <browser> [extensionDir] [outDir]');
mkdirSync(outDir, {recursive: true});

const browser = await start(exe, undefined, extensionDir);
const escapeHtml = (text) => text.replace(/[&<>]/g, (ch) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;'}[ch]));

async function attach(url, preload) {
  const {targetId} = await browser.call('Target.createTarget', {url: 'about:blank'});
  const {sessionId} = await browser.call('Target.attachToTarget', {targetId, flatten: true});
  await browser.call('Page.enable', {}, sessionId);
  if (preload) await browser.call('Page.addScriptToEvaluateOnNewDocument', {source: preload}, sessionId);
  if (url && url !== 'about:blank') await browser.call('Page.navigate', {url}, sessionId);
  const evaluate = async (expression) => {
    const {result, exceptionDetails} = await browser.call('Runtime.evaluate',
      {expression, awaitPromise: true, returnByValue: true}, sessionId);
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description?.split('\n')[0] || 'script failed');
    return result.value;
  };
  evaluate.sessionId = sessionId;
  return evaluate;
}

async function waitFor(ev, expression, label, tries = 80) {
  for (let n = 0; n < tries; n++) {
    if (await ev(expression)) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw Error('timeout: ' + label);
}

async function shot(ev, file, {width, height, scale = 1, full = true} = {}) {
  if (width && height) {
    await browser.call('Emulation.setDeviceMetricsOverride',
      {width, height, deviceScaleFactor: scale, mobile: false}, ev.sessionId);
  }
  await new Promise((resolve) => setTimeout(resolve, 200));
  const params = {format: 'png', fromSurface: true};
  if (full) {
    const metrics = await browser.call('Page.getLayoutMetrics', {}, ev.sessionId);
    const size = metrics.cssContentSize || metrics.contentSize;
    if (size) {
      params.captureBeyondViewport = true;
      params.clip = {x: 0, y: 0, width: Math.ceil(size.width), height: Math.ceil(size.height), scale: 1};
    }
  }
  const {data} = await browser.call('Page.captureScreenshot', params, ev.sessionId);
  writeFileSync(join(outDir, file), Buffer.from(data, 'base64'));
  console.log('screenshot', file);
}

async function documentPage(html, width, height) {
  const ev = await attach(null);
  await ev('document.open();document.write(' + JSON.stringify(html) + ');document.close();void 0');
  await browser.call('Emulation.setDeviceMetricsOverride',
    {width, height, deviceScaleFactor: 1, mobile: false}, ev.sessionId);
  await new Promise((resolve) => setTimeout(resolve, 150));
  return ev;
}

try {
  const {id} = await browser.load();
  const rows = exchange.snapshots.map((item) => item.record);
  const bridge = `(() => {
    const rows = ${JSON.stringify(rows)};
    chrome.tabs.query = async () => [{id: 1, url: 'https://archiveofourown.org/tags/Example/works'}];
    chrome.scripting.executeScript = async ({files, args}) => files ? [] : [{result: args[0]
      ? {kind: 'fandom', count: rows.length, rows: [], failed: 0}
      : {kind: 'fandom', count: rows.length, rows, failed: 0}}];
  })();`;

  const popup = await attach('chrome-extension://' + id + '/popup.html', bridge);
  await waitFor(popup, 'document.querySelectorAll("#ui-language option").length === 6 && document.querySelector("#page-kind").textContent !== "正在识别…"', 'popup ready');
  await popup('document.querySelector("#extract").click()');
  await waitFor(popup, 'document.querySelector("#popup-status").textContent.includes("采集完成")', 'popup extract');

  const languageFiles = [['zh-CN', 'zh'], ['en', 'en'], ['fr', 'fr'], ['de', 'de'], ['es', 'es'], ['ru', 'ru']];
  for (const [code, name] of languageFiles) {
    await popup('(() => {const s=document.querySelector("#ui-language");s.value=' + JSON.stringify(code) +
      ';s.dispatchEvent(new Event("change"))})()');
    await waitFor(popup, 'document.documentElement.lang === ' + JSON.stringify(code), 'popup lang ' + code);
    await shot(popup, 'popup-' + name + '.png', {width: 375, height: 740, scale: 2});
  }

  const manager = await attach('chrome-extension://' + id + '/manage.html');
  await waitFor(manager, 'document.querySelectorAll("#works-body tr").length === 4', 'manager rows');
  await manager('(() => {const s=document.querySelector("#ui-language");s.value="zh-CN";s.dispatchEvent(new Event("change"))})()');
  await waitFor(manager, 'document.documentElement.lang === "zh-CN"', 'manager zh');
  await shot(manager, 'manager-zh.png', {width: 1280, height: 940, scale: 1});

  await manager('document.querySelector("[data-filter=pending]").click()');
  await waitFor(manager, 'document.querySelectorAll("#works-body tr").length === 2', 'pending filter');
  await shot(manager, 'manager-completeness-zh.png', {width: 1280, height: 940, scale: 1});

  await manager('document.querySelector("[data-filter=all]").click()');
  await waitFor(manager, 'document.querySelectorAll("#works-body tr").length === 4', 'all filter');
  await manager('Array.from(document.querySelectorAll(".title-button")).find(b=>b.textContent.includes("星图")).click()');
  await waitFor(manager, '!document.querySelector("#detail-modal").hidden', 'detail modal');
  await shot(manager, 'manager-detail-zh.png', {width: 1280, height: 1040, scale: 1});

  await manager('document.querySelector("#detail-close").click()');
  await manager(String.raw`(async () => {
    const api = await import('./api.js');
    globalThis.api = api;
    URL.createObjectURL = (blob) => {globalThis.download = blob; return 'blob:test'};
    HTMLAnchorElement.prototype.click = () => {};
    await api.exportWorks('json', undefined);
    const json = await download.text();
    await api.exportWorks('csv', undefined);
    const csv = await download.text();
    globalThis.exportSample = {json, csv};
  })()`);
  const exported = await manager('exportSample');

  const jsonLines = exported.json.split('\n');
  const jsonPreview = jsonLines.slice(0, 34).join('\n') + '\n  ...';
  const csvLines = exported.csv.slice(1).split('\r\n').filter(Boolean);
  const csvPreview = [csvLines[0], ...csvLines.slice(1, 3)].join('\n   ') + '\n   ...';
  const exportHtml = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;padding:28px;background:#f6f1e7;color:#1f2a2a;font-family:Georgia,"Microsoft YaHei",serif}
    h1{font-size:22px;margin:0 0 6px} p{color:#5b6662;margin:0 0 18px;font-size:13px}
    .grid{display:grid;grid-template-columns:1fr 1fr;gap:18px}
    .card{background:#fffdf8;border:1px solid #d8cfbc;border-radius:10px;padding:16px;box-shadow:0 2px 8px rgba(0,0,0,.05)}
    .card h2{font-size:15px;margin:0 0 10px;color:#155e63}
    pre{margin:0;white-space:pre-wrap;word-break:break-all;font:11px/1.45 Consolas,monospace;color:#263331}
    .tag{display:inline-block;background:#e6f0ec;color:#155e63;border-radius:999px;padding:2px 9px;font-size:11px;margin-left:8px}
  </style><h1>拾页导出示例 <span class="tag">合成数据 · 实际 Blob 内容</span></h1>
  <p>AO3 Metadata Exchange 1.1 JSON 备份与当前合并结果 CSV（27 列，UTF-8 BOM），由隔离扩展页实际生成，节选显示。</p>
  <div class="grid">
    <div class="card"><h2>JSON · 快照备份（可导入/交由 Python）</h2><pre>${escapeHtml(jsonPreview)}</pre></div>
    <div class="card"><h2>CSV · 当前合并结果（27 列）</h2><pre>${escapeHtml(csvPreview)}</pre></div>
  </div>`;
  const exportPage = await documentPage(exportHtml, 1240, 720);
  await shot(exportPage, 'export-example-zh.png', {width: 1240, height: 720, scale: 1});

  const interopHtml = `<!doctype html><meta charset="utf-8"><style>
    *{box-sizing:border-box} body{margin:0;padding:34px;background:#f6f1e7;color:#1f2a2a;font-family:"Microsoft YaHei",Georgia,serif}
    h1{font-size:24px;margin:0 0 6px} .sub{color:#5b6662;font-size:13px;margin:0 0 26px}
    .flow{display:flex;align-items:stretch;gap:14px}
    .box{flex:1;background:#fffdf8;border:1px solid #d8cfbc;border-radius:12px;padding:16px 18px;box-shadow:0 2px 8px rgba(0,0,0,.05)}
    .box h2{font-size:16px;margin:0 0 8px;color:#155e63} .box p{font-size:12px;line-height:1.6;margin:0;color:#33403d}
    code{font:11px Consolas,monospace;background:#eef4f0;padding:1px 4px;border-radius:4px;color:#155e63}
    .arrow{display:flex;align-items:center;font-size:26px;color:#b07818;font-weight:bold}
    .note{margin-top:20px;background:#fdf3dd;border:1px solid #e7cfa0;border-radius:10px;padding:12px 16px;font-size:12px;line-height:1.6;color:#5a4318}
  </style><h1>拾页 × Python 双向互通</h1>
  <p class="sub">同一份 AO3 Metadata Exchange 1.1 快照模型 · 全程本地文件 · 扩展不联网、不自动翻页 · 合成数据示意</p>
  <div class="flow">
    <div class="box"><h2>① 浏览器扩展 v1.4.1</h2><p>弹窗/管理页采集当前页；导出 <code>JSON</code> 备份（27 字段、严格白名单）或 <code>CSV</code> 合并视图。备份含作者与摘要，请妥善保管。</p></div>
    <div class="arrow">→</div>
    <div class="box"><h2>② Python CLI v1.2.2</h2><p><code>ao3meta backup.json data/books --bundle output</code><br>一次解析生成 <code>library.json</code>、<code>library.csv</code>、<code>library.sources.json</code>、<code>extraction_report.json</code> 与 <code>exchange.json</code>。</p></div>
    <div class="arrow">→</div>
    <div class="box"><h2>③ 扩展导入恢复</h2><p>管理页“导入备份”选择 <code>exchange.json</code>，按作品编号重放快照并合并，不覆盖整条记录；重复快照不会重复保存。</p></div>
  </div>
  <div class="note">隐私边界：扩展仅使用 activeTab 与 scripting，无后台脚本、全站权限或网络请求；Python 默认离线，<code>--online</code> 需用户显式选择且受 robots/冷却限制。本工具与 AO3/OTW 无隶属关系。</div>`;
  const interopPage = await documentPage(interopHtml, 1240, 520);
  await shot(interopPage, 'python-interop-zh.png', {width: 1240, height: 520, scale: 1});
  console.log('screenshots complete');
} finally {
  await browser.close();
}
