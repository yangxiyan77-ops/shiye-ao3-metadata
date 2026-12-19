// 拾页扩展 UI 静态测试：只用 Node 标准库，不启动浏览器、不访问网络。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { languages, messages } from '../extension/messages.js';
import { translate } from '../extension/i18n.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const UI_FILES = [
  'extension/popup.html',
  'extension/popup.js',
  'extension/manage.html',
  'extension/manage.js',
  'extension/ui.css',
];

function read(relativePath) {
  return readFileSync(join(ROOT, relativePath), 'utf8');
}

const files = Object.fromEntries(UI_FILES.map((path) => [path, read(path)]));
const popupHtml = files['extension/popup.html'];
const popupJs = files['extension/popup.js'];
const manageHtml = files['extension/manage.html'];
const manageJs = files['extension/manage.js'];
const css = files['extension/ui.css'];

test('all six languages cover static UI, accessibility labels, runtime strings and validation errors', () => {
  assert.deepEqual([...languages.keys()], ['zh-CN', 'en', 'fr', 'de', 'es', 'ru']);
  const keys = new Set();
  function add(key) {
    if (/\p{Script=Han}/u.test(key)) keys.add(key.trim());
  }
  for (const html of [popupHtml, manageHtml]) {
    assert.match(html, /<select id="ui-language"/);
    for (const [, text] of html.matchAll(/>([^<>]+)</g)) add(text);
    for (const [, text] of html.matchAll(/(?:aria-label|placeholder)="([^"]+)"/g)) add(text);
  }
  for (const file of ['popup', 'manage', 'api', 'model', 'store', 'i18n']) {
    for (const [, text] of read('extension/' + file + '.js').matchAll(/'([^'\n]+)'/g)) add(text);
  }
  const slots = s => (s.match(/\{\d+\}/g) || []).sort();
  for (const key of keys) {
    assert.ok(Object.hasOwn(messages, key), 'Missing translation: ' + key);
    assert.equal(messages[key].length, languages.size - 1);
    for (const text of messages[key]) {
      assert.ok(text.trim());
      assert.doesNotMatch(text, /\p{Script=Han}/u);
      assert.deepEqual(slots(text), slots(key), key);
    }
  }
  assert.ok(keys.size > 150);
});

test('language fallback and interpolated work titles stay literal', () => {
  assert.equal(translate('当前页面','unknown'), '当前页面');
  assert.equal(translate('选择《{0}》','en','{1} $& <Δ>'), 'Select “{1} $& <Δ>”');
});

const SCHEMA_FIELDS = [
  'work_id',
  'source_url',
  'title',
  'authors',
  'fandoms',
  'rating',
  'archive_warnings',
  'categories',
  'relationships',
  'characters',
  'additional_tags',
  'language',
  'published_date',
  'updated_date',
  'completed_date',
  'words',
  'chapters_current',
  'chapters_total',
  'completed',
  'series',
  'summary',
  'kudos',
  'hits',
  'bookmarks',
  'comments',
  'extracted_at',
  'collections',
];

const ALLOWED_EXTENSION_FILES = [
  'i18n.js', 'messages.js',
  'manage.html',
  'manage.js',
  'popup.html',
  'popup.js',
  'ui.css',
];

function openingTags(html) {
  return [...html.matchAll(/<[^>]+>/g)].map((match) => match[0]);
}

function hasTestId(html, id) {
  return new RegExp(`\\bdata-testid="${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`).test(html);
}

function hasId(html, id) {
  return new RegExp(`\\bid="${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`).test(html);
}

function allTestIds(html) {
  return [...html.matchAll(/\bdata-testid="([^"]+)"/g)].map((match) => match[1]);
}

function allIds(html) {
  return [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
}

function assertUniqueIds(html, label) {
  const ids = allIds(html);
  assert.equal(new Set(ids).size, ids.length, `${label} 中存在重复 id`);
}

function assertNoInlineOrUnsafeMarkup(html, label) {
  for (const tag of openingTags(html)) {
    assert.doesNotMatch(tag, /\sstyle\s*=/i, `${label} 标签不得含内联 style：${tag}`);
    assert.doesNotMatch(tag, /\son[a-z]+\s*=/i, `${label} 标签不得含内联事件：${tag}`);
    assert.doesNotMatch(tag, /\bsrcdoc\s*=/i, `${label} 标签不得含 srcdoc`);
  }
  assert.doesNotMatch(html, /<style\b/i, `${label} 不得含内联 style 元素`);
  assert.doesNotMatch(html, /<iframe\b/i, `${label} 不得含 iframe`);
  assert.doesNotMatch(html, /<object\b/i, `${label} 不得含 object`);
  assert.doesNotMatch(html, /<embed\b/i, `${label} 不得含 embed`);
  assert.doesNotMatch(html, /<base\b/i, `${label} 不得含 base`);
  assert.doesNotMatch(html, /<img\b/i, `${label} 不得引用图片资源`);
  assert.doesNotMatch(html, /javascript:/i, `${label} 不得含 javascript: URL`);
}

function assertModuleScript(html, expectedSrc, label) {
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  assert.equal(scripts.length, 1, `${label} 应只加载一个脚本`);
  const [, attrs, body] = scripts[0];
  assert.match(attrs, /\btype="module"/i, `${label} 脚本应为 ES module`);
  assert.match(attrs, new RegExp(`\\bsrc="${expectedSrc.replace('.', '\\.')}"`), `${label} 脚本路径错误`);
  assert.equal(body.trim(), '', `${label} 不得含内联脚本代码`);
}

function assertButtonsTyped(html, label) {
  const buttons = [...html.matchAll(/<button\b[^>]*>/gi)].map((match) => match[0]);
  assert.ok(buttons.length > 0, `${label} 应包含按钮`);
  for (const button of buttons) {
    assert.match(button, /\btype="button"/i, `${label} 按钮需显式 type="button"：${button}`);
  }
}

function assertRequiredTestIds(html, required, label) {
  for (const id of required) {
    assert.ok(hasTestId(html, id), `${label} 缺少 data-testid="${id}"`);
  }
}

test('required UI files exist, are non-empty and extension directory has no extra assets', () => {
  for (const path of UI_FILES) {
    assert.ok(existsSync(join(ROOT, path)), `缺少 ${path}`);
    assert.ok(files[path].trim().length > 100, `${path} 内容过短`);
  }
  const actual = readdirSync(join(ROOT, 'extension')).sort();
  assert.deepEqual(actual, [...ALLOWED_EXTENSION_FILES,"api.js","import-worker.js","manifest.json","dom.js","model.js","store.js"].sort());
});

test('popup HTML loads only its module, has no inline/unsafe markup and keeps 375px structure', () => {
  assert.match(popupHtml, /^<!doctype html>/i);
  assert.match(popupHtml, /<html lang="zh-CN">/);
  assert.match(popupHtml, /<meta charset="utf-8">/);
  assert.match(popupHtml, /<meta name="viewport"/);
  assert.match(popupHtml, /<title>[^<]*拾页[^<]*AO3 Metadata[^<]*<\/title>/);
  const links = [...popupHtml.matchAll(/<link\b[^>]*>/gi)].map((match) => match[0]);
  assert.equal(links.length, 1, 'popup 只应加载 ui.css');
  assert.match(links[0], /\brel="stylesheet"/);
  assert.match(links[0], /\bhref="ui\.css"/);
  assertModuleScript(popupHtml, 'popup.js', 'popup.html');
  assertNoInlineOrUnsafeMarkup(popupHtml, 'popup.html');
  assertButtonsTyped(popupHtml, 'popup.html');
  assertUniqueIds(popupHtml, 'popup.html');
  assert.match(popupHtml, /拾页/);
  assert.match(popupHtml, /AO3 Metadata/);
});

test('popup exposes brand, page info, required stats, primary action and all secondary actions', () => {
  assertRequiredTestIds(
    popupHtml,
    [
      'page-kind',
      'page-count',
      'extract',
      'stat-total',
      'stat-added',
      'stat-duplicates',
      'stat-failed',
      'popup-status',
      'view-data',
      'export-json',
      'export-csv',
      'open-manager',
      'open-manager-footer',
    ],
    'popup.html',
  );
  assert.match(popupHtml, /class="[^"]*\bprimary-button\b[^"]*"[^>]*data-testid="extract"/);
  assert.match(popupHtml, /采集当前页面/);
  assert.match(popupHtml, /查看数据/);
  assert.match(popupHtml, /导出 JSON/);
  assert.match(popupHtml, /导出 CSV/);
  assert.match(popupHtml, /打开管理器/);
  assert.match(popupHtml, /仅保存作品元数据/);
  assert.match(popupHtml, /不保存正文或原始 HTML/);
  assert.match(popupHtml, /role="status"[^>]*aria-live="polite"/);
});

test('manager HTML has responsive table, search, fandom filter, details, confirmations and import', () => {
  assert.match(manageHtml, /^<!doctype html>/i);
  assert.match(manageHtml, /<html lang="zh-CN">/);
  assert.match(manageHtml, /<title>[^<]*拾页[^<]*AO3 Metadata[^<]*<\/title>/);
  assertModuleScript(manageHtml, 'manage.js', 'manage.html');
  assertNoInlineOrUnsafeMarkup(manageHtml, 'manage.html');
  assertButtonsTyped(manageHtml, 'manage.html');
  assertUniqueIds(manageHtml, 'manage.html');
  const links = [...manageHtml.matchAll(/<link\b[^>]*>/gi)].map((match) => match[0]);
  assert.equal(links.length, 1);
  assert.match(links[0], /href="ui\.css"/);

  assertRequiredTestIds(
    manageHtml,
    [
      'search-input',
      'fandom-filter',
      'works-table',
      'works-body',
      'select-all',
      'delete-selected',
      'clear-all',
      'import-button',
      'import-file',
      'export-json',
      'export-csv',
      'refresh',
      'pagination',
      'page-prev',
      'page-next',
      'page-numbers',
      'page-summary',
      'selection-hint',
      'manager-status',
      'total-count',
      'filtered-count',
      'selected-count',
      'empty-state',
      'detail-modal',
      'detail-title',
      'detail-body',
      'detail-close',
      'detail-done',
      'delete-modal',
      'delete-scope',
      'delete-cancel',
      'delete-confirm',
      'clear-modal',
      'clear-cancel',
      'clear-next',
      'clear-back',
      'clear-confirm',
    ],
    'manage.html',
  );

  assert.match(manageHtml, /<table\b[^>]*id="works-table"/);
  assert.match(manageHtml, /<tbody\b[^>]*id="works-body"/);
  assert.match(manageHtml, /<input type="search" id="search-input"/);
  assert.match(manageHtml, /placeholder="搜索标题或作者"/);
  assert.match(manageHtml, /<label for="fandom-filter">同人圈<\/label>/);
  assert.match(manageHtml, /<input type="file" id="import-file"[^>]*accept="\.json,application\/json"/);
  assert.match(manageHtml, /<nav\b[^>]*id="pagination"/);
  assert.match(manageHtml, /<button[^>]*id="page-prev"/);
  assert.match(manageHtml, /<button[^>]*id="page-next"/);
  assert.match(manageHtml, /id="page-numbers"/);
  assert.match(manageHtml, /id="page-summary"/);
  assert.match(manageHtml, /id="select-all"[^>]*aria-label="选择筛选结果全部记录"/);
  assert.match(manageHtml, /id="selection-hint"/);
  assert.match(manageHtml, /id="delete-scope"/);
  assert.match(manageHtml, /role="dialog"/);
  assert.ok((manageHtml.match(/role="alertdialog"/g) || []).length >= 2);
  assert.ok(hasId(manageHtml, 'clear-step-one'));
  assert.ok(hasId(manageHtml, 'clear-step-two'));
  assert.match(manageHtml, /id="clear-step-two" hidden/);
  assert.match(manageHtml, /再次确认/);
  assert.match(manageHtml, /确认清空全部/);
  assert.match(manageHtml, /元数据详情|作品详情/);
  assert.match(manageHtml, /原始页面 HTML/);
  assert.match(manageHtml, /role="status"[^>]*aria-live="polite"/);
});

test('CSS delivers warm paper editorial theme, deep teal + amber accents and 375px popup', () => {
  assert.match(css, /:root\s*\{[\s\S]*--paper:[\s\S]*--ink:[\s\S]*--teal:[\s\S]*--amber:/);
  assert.match(css, /\.popup-page\s*\{[^}]*\bmax-width:\s*375px;/s);
  assert.match(css, /\.popup-shell\s*\{[^}]*\bmax-width:\s*375px;/s);
  assert.doesNotMatch(css, /\.popup-(?:page|shell)\s*\{[^}]*\bmin-width:\s*375px;/s);
  assert.doesNotMatch(css, /\.popup-(?:page|shell)\s*\{[^}]*\boverflow-x:\s*hidden/s);
  assert.match(css, /\.popup-header\s*\{[^}]*flex-wrap:\s*wrap/s);
  assert.match(css, /\.action-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/s);
  assert.match(css, /\.popup-page button\s*\{[^}]*white-space:\s*normal/s);
  assert.match(css, /--font-serif:/);
  assert.match(css, /--font-sans:/);
  assert.match(css, /\.primary-button\s*\{/);
  assert.match(css, /\.secondary-button\s*\{/);
  assert.match(css, /\.status-banner\.is-error\s*\{/);
  assert.match(css, /\.works-table\s*\{/);
  assert.match(css, /\.pagination\s*\{/);
  assert.match(css, /\.page-button\s*\{/);
  assert.match(css, /\.modal-backdrop\s*\{/);
  assert.match(css, /\.detail-grid\s*\{/);
  assert.match(css, /\[hidden\]\s*\{[^}]*display:\s*none/s);
  assert.match(css, /:focus-visible\s*\{/);
  assert.match(css, /@media\s*\(max-width:\s*720px\)/);
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  assert.match(css, /\.tag-chip\s*\{/);
  assert.match(css, /\.pill-done\s*\{/);
  assert.doesNotMatch(css, /@import\b/i, 'CSS 不得引入外部样式');
  assert.doesNotMatch(css, /url\s*\(/i, 'CSS 不得引用外部或内联资源 url()');
  assert.doesNotMatch(css, /expression\s*\(/i);
});

test('popup JS uses API and localization modules and awaits every API action', () => {
  const imports = [...popupJs.matchAll(/^import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"];/gm)];
  assert.deepEqual(imports.map(m => m[2]), ['./api.js', './i18n.js']);
  assert.equal(imports[0][2], './api.js');
  const named = imports[0][1].replace(/[{}]/g, '').split(',').map((item) => item.trim()).filter(Boolean);
  for (const name of ['inspectPage', 'collectPage', 'countWorks', 'exportWorks']) {
    assert.ok(named.includes(name), `popup.js 应导入 ${name}`);
  }
  assert.doesNotMatch(popupJs, /\brequire\s*\(/);
  assert.doesNotMatch(popupJs, /\bimport\s*\(/);
  assert.match(popupJs, /await\s+inspectPage\s*\(/);
  assert.match(popupJs, /await\s+collectPage\s*\(/);
  assert.match(popupJs, /await\s+countWorks\s*\(/);
  assert.match(popupJs, /await\s+exportWorks\('json',\s*undefined\)/);
  assert.match(popupJs, /await\s+exportWorks\('csv',\s*undefined\)/);
  assert.match(popupJs, /'json'/);
  assert.match(popupJs, /'csv'/);
  assert.match(popupJs, /await openLibrary\(\)/);
  for (const kind of ["fandom:", "search:", "detail:", "unsupported:"]) {
    assert.ok(popupJs.includes(kind), `popup.js 应处理页面类型 ${kind}`);
  }
  for (const copy of ['同人圈列表', '搜索结果', '作品详情', '不支持当前页面']) {
    assert.ok(popupJs.includes(copy), `popup.js 应包含页面类型文案 ${copy}`);
  }
});

test('manager JS imports the full API contract and awaits all state-changing calls', () => {
  const imports = [...manageJs.matchAll(/^import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"];/gm)];
  assert.deepEqual(imports.map(m => m[2]), ['./api.js', './i18n.js']);
  assert.equal(imports[0][2], './api.js');
  const named = imports[0][1].replace(/[{}]/g, '').split(',').map((item) => item.trim()).filter(Boolean);
  for (const name of ['library', 'exportWorks', 'importFile', 'removeWork', 'clearWorks']) {
    assert.ok(named.includes(name), `manage.js 应导入 ${name}`);
  }
  assert.doesNotMatch(manageJs, /\brequire\s*\(/);
  assert.doesNotMatch(manageJs, /\bimport\s*\(/);
  assert.match(manageJs, /await\s+library\s*\(/);
  assert.match(manageJs, /await\s+exportWorks\('json',\s*ids\)/);
  assert.match(manageJs, /await\s+exportWorks\('csv',\s*ids\)/);
  assert.match(manageJs, /await\s+importFile\s*\(file\)/);
  assert.match(manageJs, /await\s+removeWork\s*\(id\)/);
  assert.match(manageJs, /await\s+clearWorks\s*\(\)/);
  assert.match(manageJs, /handleExport\(el\.exportJson,\s*'json'\)/);
  assert.match(manageJs, /handleExport\(el\.exportCsv,\s*'csv'\)/);
});

test('manager JS covers all 27 metadata fields and safe DOM rendering primitives', () => {
  assert.equal(SCHEMA_FIELDS.length, 27);
  for (const field of SCHEMA_FIELDS) {
    assert.match(manageJs, new RegExp(`\\b${field}\\s*:`), `manage.js 缺少字段 ${field}`);
    assert.ok(manageJs.includes(field), `manage.js 应包含字段 ${field}`);
  }
  assert.match(manageJs, /const FIELD_LABELS = Object\.freeze\(\{/);
  assert.match(manageJs, /const DETAIL_GROUPS = Object\.freeze\(\[/);
  assert.match(manageJs, /const LIST_FIELDS = new Set\(\[/);
  assert.match(manageJs, /document\.createElement\(/);
  assert.match(manageJs, /\.textContent\b/);
  assert.match(manageJs, /\.replaceChildren\(/);
  assert.match(manageJs, /\.addEventListener\(/);
  assert.match(manageJs, /function openDetail\(/);
  assert.match(manageJs, /function openDeleteModal\(/);
  assert.match(manageJs, /function confirmDelete\(/);
  assert.match(manageJs, /function showClearStepTwo\(/);
  assert.match(manageJs, /function confirmClear\(/);
  assert.match(manageJs, /function handleImportFile\(/);
  assert.match(manageJs, /function handleExport\(/);
  assert.match(manageJs, /titleOf\(record\)/);
  assert.match(manageJs, /authorsOf\(record\)\.join/);
  assert.match(manageJs, /entry\.fandoms\.includes\(state\.fandom\)/);
  assert.match(manageJs, /\.includes\(query\)/);
  assert.match(manageJs, /const PAGE_SIZE = 100;/);
  assert.match(manageJs, /function ensureIndex\(/);
  assert.match(manageJs, /function renderPagination\(/);
  assert.match(manageJs, /function syncPaginationControls\(/);
  assert.match(manageJs, /function updateSelectionHint\(/);
  assert.match(manageJs, /state\.dataVersion/);
  assert.match(manageJs, /aria-current/);
});

test('UI stays private: no raw HTML sinks, external requests, storage access or external assets', () => {
  const all = [popupHtml, popupJs, manageHtml, manageJs, css, read('extension/messages.js')];
  for (const text of all) {
    assert.doesNotMatch(text, /https?:\/\//i, 'UI 文件不得含外部 URL');
    assert.doesNotMatch(text, /\bfetch\s*\(/);
    assert.doesNotMatch(text, /XMLHttpRequest/);
    assert.doesNotMatch(text, /WebSocket/);
    assert.doesNotMatch(text, /EventSource/);
    assert.doesNotMatch(text, /sendBeacon/);
    assert.doesNotMatch(text, /\.innerHTML\b/);
    assert.doesNotMatch(text, /\.outerHTML\b/);
    assert.doesNotMatch(text, /insertAdjacentHTML/);
    assert.doesNotMatch(text, /document\.write\b/);
    assert.doesNotMatch(text, /document\.writeln\b/);
    assert.doesNotMatch(text, /createContextualFragment/);
    assert.doesNotMatch(text, /dangerouslySetInnerHTML/);
    assert.doesNotMatch(text, /\beval\s*\(/);
    assert.doesNotMatch(text, /new\s+Function\b/);
    assert.doesNotMatch(text, /localStorage|sessionStorage|indexedDB/);
  }
  for (const js of [popupJs, manageJs]) {
    assert.doesNotMatch(js, /\.style\b/, 'JS 不应写内联样式');
    assert.doesNotMatch(js, /setAttribute\(\s*['"]style['"]/);
  }
});

test('error, busy and empty states are actionable and accessible', () => {
  for (const js of [popupJs, manageJs]) {
    assert.match(js, /try\s*\{/);
    assert.match(js, /catch\s*\(error\)/);
    assert.match(js, /errorMessage\(error\)/);
    assert.match(js, /errorText\(error\)/);
    assert.doesNotMatch(js, /t\(error\.message/);
    assert.match(js, /setStatus\(/);
    assert.match(js, /is-busy/);
    assert.match(js, /aria-busy/);
  }
  assert.match(popupJs, /采集失败/);
  assert.match(popupJs, /导出失败/);
  assert.match(popupJs, /无法打开管理器/);
  assert.match(manageJs, /读取作品失败/);
  assert.match(manageJs, /删除失败/);
  assert.match(manageJs, /清空失败/);
  assert.match(manageJs, /导入失败/);
  assert.match(manageJs, /导出失败/);
  assert.match(manageJs, /还没有保存的作品/);
  assert.match(manageJs, /没有匹配的作品/);
  assert.match(manageJs, /暂时无法读取作品/);
  assert.match(manageJs, /请检查扩展状态后点击「刷新」重试/);
  assert.match(manageHtml, /schema_version 1\.0/);
  assert.match(read('extension/api.js'), /throw Error\('文件不是有效的 JSON'\)/);
  assert.match(read('extension/i18n.js'), /Object\.hasOwn\(messages, message\) \? message : '未知错误'/);
});
