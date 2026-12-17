import { openLibrary, inspectPage, collectPage, listWorks, exportWorks } from './api.js';
import { locale, setupLanguage, t } from './i18n.js';

const KIND_META = Object.freeze({
  fandom: { label: '同人圈列表', hint: '已识别同人圈列表页，可采集当前页展示的作品。' },
  search: { label: '搜索结果', hint: '已识别搜索结果页，可采集当前页展示的作品。' },
  detail: { label: '作品详情', hint: '已识别作品详情页，可采集当前作品的元数据。' },
  unsupported: { label: '不支持当前页面', hint: '请打开 AO3 作品页、同人圈列表或搜索结果页后再试。' },
});

const state = {
  kind: 'unsupported',
  count: 0,
  total: 0,
  busy: false,
  stats: null,
  inspected: false,
  totalKnown: false,
};

function byTestId(id) {
  return document.querySelector(`[data-testid="${id}"]`);
}

const el = {
  kind: byTestId('page-kind'),
  count: byTestId('page-count'),
  hint: byTestId('page-hint'),
  extract: byTestId('extract'),
  total: byTestId('stat-total'),
  added: byTestId('stat-added'),
  duplicates: byTestId('stat-duplicates'),
  failed: byTestId('stat-failed'),
  status: byTestId('popup-status'),
  viewData: byTestId('view-data'),
  exportJson: byTestId('export-json'),
  exportCsv: byTestId('export-csv'),
  openManager: byTestId('open-manager'),
  openManagerFooter: byTestId('open-manager-footer'),
};

function on(node, type, handler) {
  if (node) node.addEventListener(type, handler);
}

function toCount(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return 0;
  return Math.floor(number);
}

function formatCount(value) {
  return toCount(value).toLocaleString(locale);
}

function errorMessage(error) {
  if (error && typeof error.message === 'string' && error.message.trim()) {
    return t(error.message.trim());
  }
  if (typeof error === 'string' && error.trim()) return t(error.trim());
  return t('未知错误');
}

let statusText = () => '';
function setStatus(message, tone = 'info') {
  statusText = typeof message === 'function' ? message : () => t(message);
  if (!el.status) return;
  el.status.classList.remove('is-info', 'is-success', 'is-error');
  if (!message) {
    el.status.hidden = true;
    el.status.textContent = '';
    return;
  }
  el.status.hidden = false;
  el.status.classList.add(`is-${tone}`);
  el.status.setAttribute('role', tone === 'error' ? 'alert' : 'status');
  el.status.textContent = statusText();
}

function setButtonBusy(button, busy) {
  if (!button) return;
  button.classList.toggle('is-busy', busy);
  button.setAttribute('aria-busy', String(busy));
}

function updateControls() {
  if (el.extract) {
    el.extract.disabled = state.busy || state.kind === 'unsupported';
  }
  if (el.exportJson) el.exportJson.disabled = state.busy;
  if (el.exportCsv) el.exportCsv.disabled = state.busy;
}

function normalizeKind(kind) {
  return typeof kind === 'string' && Object.prototype.hasOwnProperty.call(KIND_META, kind)
    ? kind
    : 'unsupported';
}

function renderPage(info) {
  const kind = normalizeKind(info && info.kind);
  state.inspected = true;
  state.kind = kind;
  state.count = kind === 'unsupported' ? 0 : toCount(info && info.count);
  const meta = KIND_META[kind];
  if (el.kind) el.kind.textContent = t(meta.label);
  if (el.hint) el.hint.textContent = t(meta.hint);
  if (el.count) {
    el.count.textContent = kind === 'unsupported' ? '—' : t('{0} 条', formatCount(state.count));
    el.count.dataset.count = String(state.count);
  }
  if (el.extract) {
    el.extract.title = kind === 'unsupported' ? t('当前页面不受支持') : '';
  }
  updateControls();
}

function renderTotal(total) {
  state.totalKnown = true;
  state.total = toCount(total);
  if (el.total) el.total.textContent = formatCount(state.total);
}

function renderStats() {
  if (!state.stats) return;
  for (const [key, value] of Object.entries(state.stats)) {
    if (el[key]) el[key].textContent = formatCount(value);
  }
}

async function handleExtract() {
  if (state.busy) return;
  if (state.kind === 'unsupported') {
    setStatus(KIND_META.unsupported.hint, 'error');
    return;
  }
  state.busy = true;
  setButtonBusy(el.extract, true);
  updateControls();
  setStatus('正在采集当前页面…', 'info');
  try {
    const result = await collectPage();
    const added = toCount(result && result.added);
    const duplicates = toCount(result && result.duplicates);
    const failed = toCount(result && result.failed);
    let total;
    if (result && typeof result.total !== 'undefined' && result.total !== null) {
      total = toCount(result.total);
    } else {
      try {
        const rows = await listWorks();
        total = Array.isArray(rows) ? rows.length : state.total;
      } catch (error) {
        total = state.total;
      }
    }
    renderTotal(total);
    state.stats = { added, duplicates, failed };
    renderStats();
    setStatus(
      () => [t('采集完成'), t('新增') + ' ' + formatCount(added),
        t('重复') + ' ' + formatCount(duplicates), t('失败') + ' ' + formatCount(failed),
        t('总记录') + ' ' + formatCount(total)].join(' · '),
      failed > 0 ? 'info' : 'success',
    );
  } catch (error) {
    setStatus(() => t('采集失败') + ' · ' + errorMessage(error), 'error');
  } finally {
    state.busy = false;
    setButtonBusy(el.extract, false);
    updateControls();
  }
}

async function handleExport(button, format) {
  if (state.busy) return;
  if (state.total <= 0) {
    setStatus('还没有可导出的作品，请先采集当前页面。', 'error');
    return;
  }
  state.busy = true;
  setButtonBusy(button, true);
  updateControls();
  setStatus(() => t('正在准备 {0} 导出…', format.toUpperCase()), 'info');
  try {
    if (format === 'json') {
      await exportWorks('json', undefined);
    } else {
      await exportWorks('csv', undefined);
    }
    setStatus(() => t('{0} 导出已开始，请查看浏览器下载。', format.toUpperCase()), 'success');
  } catch (error) {
    setStatus(() => t('导出失败') + ' · ' + errorMessage(error), 'error');
  } finally {
    state.busy = false;
    setButtonBusy(button, false);
    updateControls();
  }
}

async function openManager() {
  try {
    await openLibrary();
  } catch (error) {
    setStatus(() => t('无法打开管理器') + ' · ' + errorMessage(error), 'error');
  }
}

async function init() {
  updateControls();
  try {
    const info = await inspectPage();
    renderPage(info);
  } catch (error) {
    renderPage({ kind: 'unsupported', count: 0 });
    setStatus(() => t('无法识别当前页面') + ' · ' + errorMessage(error), 'error');
  }
  try {
    const rows = await listWorks();
    const list = Array.isArray(rows) ? rows : [];
    renderTotal(list.length);
  } catch (error) {
    state.total = 0;
    if (el.total) el.total.textContent = '—';
    setStatus(() => t('读取作品总数失败') + ' · ' + errorMessage(error), 'error');
  }
  updateControls();
}

on(el.extract, 'click', handleExtract);
on(el.viewData, 'click', openManager);
on(el.openManager, 'click', openManager);
on(el.openManagerFooter, 'click', openManager);
on(el.exportJson, 'click', () => handleExport(el.exportJson, 'json'));
on(el.exportCsv, 'click', () => handleExport(el.exportCsv, 'csv'));

setupLanguage(() => {
  if (state.inspected) renderPage(state);
  if (state.totalKnown) renderTotal(state.total);
  renderStats();
  el.status.textContent = statusText();
});

init().catch((error) => {
  setStatus(() => t('初始化失败') + ' · ' + errorMessage(error), 'error');
  updateControls();
});
