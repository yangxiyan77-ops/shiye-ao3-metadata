import { library, readWork, workUrl, lastFailures, observeFailures, exportWorks, importFile, removeWork, clearWorks } from './api.js';
import { errorText, locale, setupLanguage, t } from './i18n.js';

const FIELD_LABELS = Object.freeze({
  work_id: '作品编号',
  source_url: '来源链接',
  title: '标题',
  authors: '作者',
  fandoms: '同人圈',
  rating: '分级',
  archive_warnings: '预警',
  categories: '分类',
  relationships: '关系',
  characters: '角色',
  additional_tags: '附加标签',
  language: '语言',
  published_date: '发布日期',
  updated_date: '更新日期',
  completed_date: '完结日期',
  words: '字数',
  chapters_current: '当前章节',
  chapters_total: '总章节',
  completed: '完结状态',
  series: '系列',
  collections: '合集',
  summary: '摘要',
  kudos: 'Kudos',
  hits: '点击',
  bookmarks: '收藏',
  comments: '评论',
  extracted_at: '采集时间',
});

const DETAIL_GROUPS = Object.freeze([
  { title: '作品与来源', fields: ['work_id', 'title', 'authors', 'source_url'] },
  {
    title: '分类与标签',
    fields: [
      'rating',
      'archive_warnings',
      'categories',
      'fandoms',
      'relationships',
      'characters',
      'additional_tags',
      'series',
      'collections',
      'language',
    ],
  },
  {
    title: '进度与互动',
    fields: [
      'completed',
      'chapters_current',
      'chapters_total',
      'words',
      'kudos',
      'hits',
      'bookmarks',
      'comments',
    ],
  },
  {
    title: '时间与摘要',
    fields: ['published_date', 'updated_date', 'completed_date', 'summary', 'extracted_at'],
  },
]);

const LIST_FIELDS = new Set([
  'authors',
  'fandoms',
  'archive_warnings',
  'categories',
  'relationships',
  'characters',
  'additional_tags',
  'series',
  'collections',
]);

const WIDE_FIELDS = new Set(['summary', 'source_url']);

const PAGE_SIZE = 100;

const state = {
  works: [],
  visible: [],
  visibleIds: new Set(),
  visibleSelectable: 0,
  selected: new Set(),
  page: 1,
  totalPages: 1,
  dataVersion: 0,
  search: '',
  fandom: '',
  coverage: 'all',
  details: new Set(),
  collectionChecks: new Set(),
  busy: false,
  loadFailed: false,
  activeModal: null,
  detailRecord: null,
  lastFocused: null,
};

function byTestId(id) {
  return document.querySelector(`[data-testid="${id}"]`);
}

const el = {
  search: byTestId('search-input'),
  fandom: byTestId('fandom-filter'),
  table: byTestId('works-table'),
  body: byTestId('works-body'),
  selectAll: byTestId('select-all'),
  deleteSelected: byTestId('delete-selected'),
  clearAll: byTestId('clear-all'),
  importFile: byTestId('import-file'),
  importButton: byTestId('import-button'),
  exportJson: byTestId('export-json'),
  exportCsv: byTestId('export-csv'),
  refresh: byTestId('refresh'),
  selectionHint: byTestId('selection-hint'),
  pagination: byTestId('pagination'),
  pagePrev: byTestId('page-prev'),
  pageNext: byTestId('page-next'),
  pageNumbers: byTestId('page-numbers'),
  pageSummary: byTestId('page-summary'),
  status: byTestId('manager-status'),
  totalCount: byTestId('total-count'),
  filteredCount: byTestId('filtered-count'),
  selectedCount: byTestId('selected-count'),
  emptyState: byTestId('empty-state'),
  emptyTitle: document.getElementById('empty-title'),
  emptyHint: document.getElementById('empty-hint'),
  detailModal: byTestId('detail-modal'),
  detailTitle: byTestId('detail-title'),
  detailSubtitle: document.getElementById('detail-subtitle'),
  detailBody: byTestId('detail-body'),
  detailClose: byTestId('detail-close'),
  detailDone: byTestId('detail-done'),
  deleteModal: byTestId('delete-modal'),
  deleteCount: document.getElementById('delete-count'),
  deletePreview: document.getElementById('delete-preview'),
  deleteCancel: byTestId('delete-cancel'),
  deleteConfirm: byTestId('delete-confirm'),
  clearModal: byTestId('clear-modal'),
  clearDialog: document.getElementById('clear-dialog'),
  clearStepOne: document.getElementById('clear-step-one'),
  clearStepTwo: document.getElementById('clear-step-two'),
  clearTotal: document.getElementById('clear-total'),
  clearCancel: byTestId('clear-cancel'),
  clearNext: byTestId('clear-next'),
  clearBack: byTestId('clear-back'),
  clearConfirm: byTestId('clear-confirm'),
};

function on(node, type, handler) {
  if (node) node.addEventListener(type, handler);
}

function toText(value) {
  if (value === null || typeof value === 'undefined') return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return '';
}

function toList(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => toText(item).trim())
    .filter((item) => item.length > 0);
}

function asRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}

function titleOf(record) {
  const title = toText(record.title).trim();
  return title || t('未命名作品');
}

function authorsOf(record) {
  return toList(record.authors);
}

function fandomsOf(record) {
  return toList(record.fandoms);
}

function workIdOf(record) {
  return toText(record.work_id).trim();
}

function toNonNegative(value) {
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) return 0;
  return Math.floor(number);
}

function formatCount(value) {
  return toNonNegative(value).toLocaleString(locale);
}

function formatNumber(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value.toLocaleString(locale);
  }
  return toText(value).trim();
}

function errorMessage(error) {
  return errorText(error);
}

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (typeof text !== 'undefined' && text !== null) node.textContent = String(text);
  return node;
}

function clearNode(node) {
  if (node) node.replaceChildren();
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
  const busy = state.busy;
  const selectable = state.visibleSelectable;
  if (el.deleteSelected) el.deleteSelected.disabled = busy || state.selected.size === 0;
  if (el.clearAll) el.clearAll.disabled = busy || state.works.length === 0;
  if (el.refresh) el.refresh.disabled = busy;
  if (el.importButton) el.importButton.disabled = busy;
  if (el.importFile) el.importFile.disabled = busy;
  if (el.exportJson) el.exportJson.disabled = busy || state.works.length === 0;
  if (el.exportCsv) el.exportCsv.disabled = busy || state.works.length === 0;
  if (el.selectAll) el.selectAll.disabled = busy || selectable === 0;
  syncPaginationControls();
}

function updateOverview() {
  if (el.totalCount) el.totalCount.textContent = formatCount(state.works.length);
  if (el.filteredCount) el.filteredCount.textContent = formatCount(state.visible.length);
  if (el.selectedCount) el.selectedCount.textContent = formatCount(state.selected.size);
  updateControls();
}

function updateSelectionHint() {
  if (!el.selectionHint) return;
  el.selectionHint.textContent = state.selected.size > 0
    ? t('已选择 {0} 条记录（可跨页）；删除将同时移除所有已选记录，并会二次确认数量。', formatCount(state.selected.size))
    : t('表头全选作用于当前筛选集全部记录（跨页）；导出同样包含整个筛选集。');
}

function syncSelectionUi() {
  if (el.body) {
    const checkboxes = el.body.querySelectorAll('input[type="checkbox"]');
    checkboxes.forEach((checkbox) => {
      const id = checkbox.dataset.workId || '';
      checkbox.checked = id !== '' && state.selected.has(id);
      const row = checkbox.closest('tr');
      if (row) row.classList.toggle('is-selected', checkbox.checked);
    });
  }
  const selectable = state.visibleSelectable;
  let selectedVisible = 0;
  for (const id of state.selected) {
    if (state.visibleIds.has(id)) selectedVisible += 1;
  }
  if (el.selectAll) {
    el.selectAll.checked = selectable > 0 && selectedVisible === selectable;
    el.selectAll.indeterminate = selectedVisible > 0 && selectedVisible < selectable;
  }
  if (el.selectedCount) el.selectedCount.textContent = formatCount(state.selected.size);
  updateSelectionHint();
  updateControls();
}

function needsDetail(row) {
  const missingDate = row.completed === true && row.chapters_total !== 1 && !row.completed_date;
  return (!state.details.has(row.work_id) && (!row.published_date || missingDate))
    || (!state.collectionChecks.has(row.work_id) && !row.collections);
}

// 统计以全库为分母，列表和导出再与关键词及同人圈条件取交集。
const coverage = {
  all: ['全部作品', () => true],
  published: ['有发布日期', row => !!row.published_date],
  unpublished: ['缺发布日期', row => !row.published_date],
  dated: ['有完结日期', row => !!row.completed_date],
  collected: ['有合集名称', row => !!row.collections?.length],
  unnamed: ['缺合集名称', row => !row.collections?.length],
  pending: ['待采集详情', needsDetail],
};

function renderFailures() {
  const failed = lastFailures();
  document.getElementById('parse-failures').textContent = failed === null ? '—' : formatCount(failed);
}

let searchIndex = null;
let visibleCache = null;

function ensureIndex() {
  if (searchIndex && searchIndex.version === state.dataVersion && searchIndex.locale === locale) {
    return searchIndex;
  }
  const entries = [];
  // 保存全库计数，避免为每一部作品再保存一份各字段的布尔对象。
  const checks = Object.entries(coverage);
  const counts = Object.fromEntries(checks.map(([key]) => [key, 0]));
  const allFandoms = new Set();
  for (const record of state.works) {
    const id = workIdOf(record);
    const fandoms = fandomsOf(record);
    const haystack = [titleOf(record), authorsOf(record).join(' ')].join(' ').toLowerCase();
    for (const [key, [, test]] of checks) {
      if (test(record)) counts[key] += 1;
    }
    for (const fandom of fandoms) allFandoms.add(fandom);
    entries.push({ record, id, fandoms, haystack });
  }
  searchIndex = { version: state.dataVersion, locale, entries, counts, allFandoms };
  return searchIndex;
}

function renderCoverage() {
  const group = document.getElementById('coverage-actions');
  group.replaceChildren();
  renderFailures();
  const { counts } = ensureIndex();
  for (const [key, [label]] of Object.entries(coverage)) {
    const button = make('button', 'coverage-button', t(label));
    button.type = 'button';
    button.dataset.filter = key;
    button.setAttribute('aria-pressed', String(key === state.coverage));
    button.append(make('strong', '', formatCount(counts[key])));
    button.addEventListener('click', () => {
      state.coverage = state.coverage === key ? 'all' : key;
      state.page = 1;
      for (const item of group.children) {
        item.setAttribute('aria-pressed', String(item.dataset.filter === state.coverage));
      }
      renderWorks();
    });
    group.append(button);
  }
}

function computeVisible() {
  const query = state.search.trim().toLowerCase();
  const key = [state.dataVersion, locale, state.coverage, state.fandom, query].join('\u0001');
  if (visibleCache && visibleCache.key === key) return visibleCache;
  const records = [];
  const ids = new Set();
  let selectable = 0;
  const test = coverage[state.coverage][1];
  for (const entry of ensureIndex().entries) {
    if (!test(entry.record)) continue;
    if (state.fandom && !entry.fandoms.includes(state.fandom)) continue;
    if (query && !entry.haystack.includes(query)) continue;
    records.push(entry.record);
    if (entry.id !== '') {
      ids.add(entry.id);
      selectable += 1;
    }
  }
  visibleCache = { key, records, ids, selectable };
  return visibleCache;
}

function populateFandoms() {
  if (!el.fandom) return;
  const { allFandoms: fandoms } = ensureIndex();
  if (state.fandom && !fandoms.has(state.fandom)) state.fandom = '';
  const sorted = Array.from(fandoms).sort((a, b) => a.localeCompare(b, locale));
  el.fandom.replaceChildren();
  const allOption = document.createElement('option');
  allOption.value = '';
  allOption.textContent = t('全部同人圈');
  el.fandom.append(allOption);
  for (const fandom of sorted) {
    const option = document.createElement('option');
    option.value = fandom;
    option.textContent = fandom;
    el.fandom.append(option);
  }
  el.fandom.value = state.fandom;
}

function buildRow(record) {
  const id = workIdOf(record);
  const title = titleOf(record);
  const row = document.createElement('tr');

  const selectCell = make('td', 'col-select');
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.className = 'row-check';
  checkbox.dataset.testid = 'row-select';
  checkbox.dataset.workId = id;
  checkbox.checked = id !== '' && state.selected.has(id);
  checkbox.disabled = id === '';
  checkbox.setAttribute('aria-label', t('选择《{0}》', title));
  checkbox.addEventListener('change', () => {
    if (!id) return;
    if (checkbox.checked) state.selected.add(id);
    else state.selected.delete(id);
    syncSelectionUi();
  });
  selectCell.append(checkbox);
  row.append(selectCell);

  const workCell = make('td', 'work-cell');
  workCell.dataset.label = t('作品');
  const titleLine = make('div', 'work-title-line');
  const titleButton = make('button', 'title-button', title);
  titleButton.type = 'button';
  titleButton.dataset.testid = 'title-button';
  titleButton.addEventListener('click', () => loadDetail(record));
  titleLine.append(titleButton);
  const rating = toText(record.rating).trim();
  if (rating) titleLine.append(make('span', 'rating-chip', rating));
  workCell.append(titleLine);
  const metaLine = make('div', 'work-meta');
  if (id) metaLine.append(sourceLink(record, '#' + id, 'id-chip'));
  const language = toText(record.language).trim();
  if (language) metaLine.append(make('span', '', language));
  if (metaLine.childElementCount > 0) workCell.append(metaLine);
  row.append(workCell);

  const authors = authorsOf(record);
  const authorsCell = make('td', 'authors-cell', authors.length > 0 ? authors.join(locale === 'zh-CN' ? '、' : ', ') : t('佚名'));
  authorsCell.dataset.label = t('作者');
  row.append(authorsCell);

  const fandomsCell = make('td', 'fandoms-cell');
  fandomsCell.dataset.label = t('同人圈');
  const fandoms = fandomsOf(record);
  if (fandoms.length === 0) {
    fandomsCell.append(make('span', 'tag-chip is-muted', t('未分类')));
  } else {
    const chipRow = make('div', 'chip-row');
    for (const fandom of fandoms.slice(0, 2)) {
      chipRow.append(make('span', 'tag-chip', fandom));
    }
    if (fandoms.length > 2) {
      chipRow.append(make('span', 'tag-more', `+${fandoms.length - 2}`));
    }
    fandomsCell.append(chipRow);
  }
  row.append(fandomsCell);

  const dataCell = make('td', 'data-cell');
  dataCell.dataset.label = t('进度与数据');
  const wordText = formatNumber(record.words);
  dataCell.append(make('div', 'data-primary', wordText ? t('{0} 字', wordText) : t('字数未记录')));
  const secondary = make('div', 'data-secondary');
  const current = record.chapters_current;
  const total = record.chapters_total;
  let chapterText = t('章节未记录');
  if (typeof current === 'number' && Number.isFinite(current)) {
    chapterText =
      typeof total === 'number' && Number.isFinite(total)
        ? t('{0} 章', `${current}/${total}`)
        : t('{0} 章', `${current}/?`);
  } else if (typeof total === 'number' && Number.isFinite(total)) {
    chapterText = t('{0} 章', `?/${total}`);
  }
  secondary.append(make('span', '', chapterText));
  let completionLabel = t('状态未知');
  let statusClass = 'pill pill-unknown';
  if (record.completed === true) {
    completionLabel = t('已完结');
    statusClass = 'pill pill-done';
  } else if (record.completed === false) {
    completionLabel = t('连载中');
    statusClass = 'pill pill-ongoing';
  }
  secondary.append(make('span', statusClass, completionLabel));
  dataCell.append(secondary);
  row.append(dataCell);

  const updated = toText(record.updated_date).trim();
  const dateCell = make('td', 'date-cell', updated || '—');
  dateCell.dataset.label = t('更新日期');
  row.append(dateCell);

  const actionsCell = make('td', 'actions-cell');
  actionsCell.dataset.label = t('操作');
  const detailButton = make('button', 'row-detail-button', t('详情'));
  detailButton.type = 'button';
  detailButton.dataset.testid = 'detail-button';
  detailButton.setAttribute('aria-label', t('查看《{0}》的完整元数据', title));
  detailButton.addEventListener('click', () => loadDetail(record));
  actionsCell.append(detailButton);
  row.append(actionsCell);

  return row;
}

function pageTokens(current, total) {
  if (total <= 1) return [1];
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
  const pages = new Set([1, total, current - 1, current, current + 1]);
  const sorted = [...pages].filter((page) => page >= 1 && page <= total).sort((a, b) => a - b);
  const tokens = [];
  let previous = 0;
  for (const page of sorted) {
    if (previous && page - previous > 1) tokens.push('…');
    tokens.push(page);
    previous = page;
  }
  return tokens;
}

function syncPaginationControls() {
  if (el.pagePrev) el.pagePrev.disabled = state.busy || state.page <= 1;
  if (el.pageNext) el.pageNext.disabled = state.busy || state.page >= state.totalPages;
}

function renderPagination(totalPages) {
  const show = state.visible.length > 0;
  if (el.pagination) el.pagination.hidden = !show;
  if (el.pageNumbers) {
    el.pageNumbers.replaceChildren();
    if (show) {
      for (const token of pageTokens(state.page, totalPages)) {
        if (token === '…') {
          const ellipsis = make('span', 'page-ellipsis', '…');
          ellipsis.setAttribute('aria-hidden', 'true');
          el.pageNumbers.append(ellipsis);
          continue;
        }
        const button = make('button', `page-button${token === state.page ? ' is-current' : ''}`, formatCount(token));
        button.type = 'button';
        button.dataset.page = String(token);
        button.dataset.testid = `page-${token}`;
        button.setAttribute('aria-label', t('第 {0} 页', formatCount(token)));
        if (token === state.page) button.setAttribute('aria-current', 'page');
        button.addEventListener('click', () => {
          if (state.busy || state.page === token) return;
          state.page = token;
          renderWorks();
        });
        el.pageNumbers.append(button);
      }
    }
  }
  if (el.pageSummary) {
    el.pageSummary.textContent = show
      ? t('第 {0} 页，共 {1} 页', formatCount(state.page), formatCount(totalPages))
      : '';
  }
  syncPaginationControls();
}

function renderWorks({ resetPage = false } = {}) {
  if (resetPage) state.page = 1;
  const visible = computeVisible();
  state.visible = visible.records;
  state.visibleIds = visible.ids;
  state.visibleSelectable = visible.selectable;
  for (const id of Array.from(state.selected)) {
    if (!state.visibleIds.has(id)) state.selected.delete(id);
  }
  const totalPages = Math.max(1, Math.ceil(state.visible.length / PAGE_SIZE));
  state.totalPages = totalPages;
  if (state.page > totalPages) state.page = totalPages;
  if (state.page < 1) state.page = 1;
  if (el.body) {
    el.body.replaceChildren();
    const start = (state.page - 1) * PAGE_SIZE;
    for (const record of state.visible.slice(start, start + PAGE_SIZE)) {
      el.body.append(buildRow(record));
    }
  }
  if (el.table) el.table.hidden = state.visible.length === 0;
  if (el.emptyState) el.emptyState.hidden = state.visible.length !== 0;
  if (state.visible.length === 0) {
    if (el.emptyTitle && el.emptyHint) {
      if (state.loadFailed) {
        el.emptyTitle.textContent = t('暂时无法读取作品');
        el.emptyHint.textContent = t('请检查扩展状态后点击「刷新」重试。');
      } else if (state.works.length === 0) {
        el.emptyTitle.textContent = t('还没有保存的作品');
        el.emptyHint.textContent = t('在 AO3 页面点击「采集当前页面」后，作品元数据会出现在这里。');
      } else {
        el.emptyTitle.textContent = t('没有匹配的作品');
        el.emptyHint.textContent = t('试试更换搜索关键词或清空同人圈筛选。');
      }
    }
  }
  renderPagination(totalPages);
  syncSelectionUi();
  updateOverview();
}

async function loadWorks({ reportError = true } = {}) {
  try {
    const entries = await library({ compact: true });
    const list = [];
    state.details = new Set();
    state.collectionChecks = new Set();
    for (const { row, hasDetail, checkedCollections } of entries) {
      list.push(asRecord(row));
      if (hasDetail) state.details.add(row.work_id);
      if (checkedCollections) state.collectionChecks.add(row.work_id);
    }
    state.works = list;
    state.dataVersion += 1;
    state.loadFailed = false;
    searchIndex = visibleCache = null;
    // renderWorks 依据当前筛选集合处理选择项，无需另建全库 ID 集合。
    populateFandoms();
    renderCoverage();
    renderWorks();
    return true;
  } catch (error) {
    state.loadFailed = true;
    if (reportError) setStatus(() => t('读取作品失败') + ' · ' + errorMessage(error), 'error');
    renderWorks();
    return false;
  }
}

function sourceLink(record, label, className) {
  const expected = workUrl(record);
  if (!expected) return make('span', className, label);
  const link = make('a', className, label);
  link.href = expected;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.title = t('打开原作品');
  return link;
}

function formatDetailValue(field, record) {
  const value = record[field];
  if (value == null && ['published_date', 'completed_date', 'collections'].includes(field)) {
    if (field === 'collections' && state.details.has(record.work_id) && !state.collectionChecks.has(record.work_id)) {
      return make('span', 'detail-empty', t('旧版详情未采集合集'));
    }
    const absent = field === 'completed_date' && record.completed === false
      ? '未完结，不适用'
      : state.details.has(record.work_id) ? '详情快照未提供' : '未采集详情';
    return make('span', 'detail-empty', t(absent));
  }
  if (field === 'completed') {
    if (value === true) return make('span', 'pill pill-done', t('已完结'));
    if (value === false) return make('span', 'pill pill-ongoing', t('连载中'));
    return make('span', 'detail-empty', '—');
  }
  if (LIST_FIELDS.has(field)) {
    const items = toList(value);
    if (items.length === 0) return make('span', 'detail-empty', '—');
    const chipRow = make('div', 'chip-row');
    for (const item of items) chipRow.append(make('span', 'tag-chip', item));
    return chipRow;
  }
  if (value === null || typeof value === 'undefined' || value === '') {
    return make('span', 'detail-empty', '—');
  }
  if (field === 'summary') return make('p', 'detail-summary', toText(value));
  if (field === 'source_url') return sourceLink(record, toText(value), 'detail-mono');
  if (typeof value === 'number') return make('span', '', formatNumber(value));
  if (typeof value === 'boolean') return make('span', '', value ? t('是') : t('否'));
  return make('span', '', toText(value));
}

// 连续点击时只接受最后一次查询，翻页后丢弃旧行的响应。
let detailRequest = 0;
async function loadDetail(row) {
  const request = ++detailRequest;
  const current = () => {
    const start = (state.page - 1) * PAGE_SIZE;
    return request === detailRequest && !state.activeModal &&
      state.visible.slice(start, start + PAGE_SIZE).includes(row);
  };
  try {
    const record = await readWork(row.work_id);
    if (!current()) return;
    if (!record) {
      await loadWorks();
      return;
    }
    openDetail(record);
  } catch {
    if (current()) setStatus('暂时无法读取作品', 'error');
  }
}

function openDetail(record) {
  if (!record) return;
  state.detailRecord = record;
  const title = titleOf(record);
  const id = workIdOf(record);
  if (el.detailTitle) el.detailTitle.textContent = title;
  if (el.detailSubtitle) {
    el.detailSubtitle.textContent = id ? t('作品编号') + ' #' + id : t('无可靠作品编号');
  }
  clearNode(el.detailBody);
  if (el.detailBody) {
    el.detailBody.append(
      make('p', 'privacy-hint', t('仅展示元数据字段，不包含章节正文或原始页面 HTML。')),
    );
    for (const group of DETAIL_GROUPS) {
      const section = make('section', 'detail-group');
      section.append(make('h3', 'detail-group-title', t(group.title)));
      const grid = make('dl', 'detail-grid');
      for (const field of group.fields) {
        const item = make('div', WIDE_FIELDS.has(field) ? 'detail-item is-wide' : 'detail-item');
        const term = make('dt');
        term.append(make('span', '', t(FIELD_LABELS[field])));
        term.append(make('span', 'field-key', field));
        const description = make('dd');
        description.append(formatDetailValue(field, record));
        item.append(term, description);
        grid.append(item);
      }
      section.append(grid);
      el.detailBody.append(section);
    }
  }
  if (state.activeModal !== el.detailModal) openModal(el.detailModal, el.detailClose);
}

function openModal(modal, focusTarget) {
  if (!modal) return;
  state.lastFocused = document.activeElement;
  modal.hidden = false;
  modal.dataset.busy = 'false';
  state.activeModal = modal;
  document.body.classList.add('has-modal');
  if (focusTarget && typeof focusTarget.focus === 'function') focusTarget.focus();
}

function closeModal(modal) {
  if (!modal) return;
  modal.hidden = true;
  if (modal === el.detailModal) {
    state.detailRecord = null;
    clearNode(el.detailBody);
  }
  modal.dataset.busy = 'false';
  if (state.activeModal === modal) state.activeModal = null;
  if (!document.querySelector('.modal-backdrop:not([hidden])')) {
    document.body.classList.remove('has-modal');
  }
  if (state.lastFocused && typeof state.lastFocused.focus === 'function') {
    state.lastFocused.focus();
  }
  state.lastFocused = null;
}

function resetClearModal() {
  if (el.clearStepOne) el.clearStepOne.hidden = false;
  if (el.clearStepTwo) el.clearStepTwo.hidden = true;
  if (el.clearDialog) {
    el.clearDialog.setAttribute('aria-labelledby', 'clear-title');
    el.clearDialog.setAttribute('aria-describedby', 'clear-desc');
  }
}

function setupModalDismissal() {
  for (const modal of [el.detailModal, el.deleteModal, el.clearModal]) {
    if (!modal) continue;
    modal.addEventListener('click', (event) => {
      if (event.target !== modal) return;
      if (modal.dataset.busy === 'true') return;
      if (modal === el.clearModal) resetClearModal();
      closeModal(modal);
    });
  }
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !state.activeModal) return;
    if (state.activeModal.dataset.busy === 'true') return;
    if (state.activeModal === el.clearModal) resetClearModal();
    closeModal(state.activeModal);
  });
}

function handleSearchInput(event) {
  state.search = event.target.value;
  state.page = 1;
  renderWorks();
}

function handleFandomChange(event) {
  state.fandom = event.target.value;
  state.page = 1;
  renderWorks();
}

function handleSelectAll(event) {
  const checked = event.target.checked;
  const selectable = state.visible.map(workIdOf).filter((id) => id !== '');
  for (const id of selectable) {
    if (checked) state.selected.add(id);
    else state.selected.delete(id);
  }
  syncSelectionUi();
}

function openDeleteModal() {
  const ids = Array.from(state.selected);
  if (ids.length === 0) {
    setStatus('请先选择要删除的作品记录。', 'error');
    return;
  }
  const records = state.works.filter((record) => state.selected.has(workIdOf(record)));
  if (el.deleteCount) el.deleteCount.textContent = formatCount(records.length);
  clearNode(el.deletePreview);
  if (el.deletePreview) {
    const previewLimit = 6;
    for (const record of records.slice(0, previewLimit)) {
      const id = workIdOf(record);
      el.deletePreview.append(make('li', '', `${titleOf(record)}${id ? ` · #${id}` : ''}`));
    }
    if (records.length > previewLimit) {
      el.deletePreview.append(make('li', '', t('以及另外 {0} 条记录', formatCount(records.length - previewLimit))));
    }
  }
  if (state.activeModal !== el.deleteModal) openModal(el.deleteModal, el.deleteCancel);
}

async function confirmDelete() {
  if (state.busy) return;
  const ids = Array.from(state.selected);
  if (ids.length === 0) {
    closeModal(el.deleteModal);
    return;
  }
  state.busy = true;
  if (el.deleteModal) el.deleteModal.dataset.busy = 'true';
  setButtonBusy(el.deleteConfirm, true);
  if (el.deleteConfirm) el.deleteConfirm.disabled = true;
  if (el.deleteCancel) el.deleteCancel.disabled = true;
  updateControls();
  setStatus(() => t('正在删除 {0} 条记录…', formatCount(ids.length)), 'info');
  try {
    for (const id of ids) {
      await removeWork(id);
    }
    state.selected.clear();
    await loadWorks({ reportError: false });
    closeModal(el.deleteModal);
    setStatus(() => t('已删除 {0} 条记录。', formatCount(ids.length)), 'success');
  } catch (error) {
    await loadWorks({ reportError: false });
    closeModal(el.deleteModal);
    setStatus(() => t('删除失败') + ' · ' + errorMessage(error), 'error');
  } finally {
    state.busy = false;
    if (el.deleteModal) el.deleteModal.dataset.busy = 'false';
    if (el.deleteConfirm) el.deleteConfirm.disabled = false;
    if (el.deleteCancel) el.deleteCancel.disabled = false;
    setButtonBusy(el.deleteConfirm, false);
    updateControls();
  }
}

function openClearModal() {
  if (state.works.length === 0) {
    setStatus('当前没有可清空的记录。', 'error');
    return;
  }
  if (el.clearTotal) el.clearTotal.textContent = formatCount(state.works.length);
  resetClearModal();
  openModal(el.clearModal, el.clearCancel);
}

function showClearStepTwo() {
  if (el.clearStepOne) el.clearStepOne.hidden = true;
  if (el.clearStepTwo) el.clearStepTwo.hidden = false;
  if (el.clearDialog) {
    el.clearDialog.setAttribute('aria-labelledby', 'clear-title-two');
    el.clearDialog.setAttribute('aria-describedby', 'clear-desc-two');
  }
  if (el.clearConfirm && typeof el.clearConfirm.focus === 'function') el.clearConfirm.focus();
}

function showClearStepOne() {
  resetClearModal();
  if (el.clearNext && typeof el.clearNext.focus === 'function') el.clearNext.focus();
}

async function confirmClear() {
  if (state.busy) return;
  state.busy = true;
  if (el.clearModal) el.clearModal.dataset.busy = 'true';
  setButtonBusy(el.clearConfirm, true);
  if (el.clearConfirm) el.clearConfirm.disabled = true;
  if (el.clearBack) el.clearBack.disabled = true;
  updateControls();
  setStatus('正在清空全部记录…', 'info');
  try {
    await clearWorks();
    state.works = [];
    state.visible = [];
    state.visibleIds = new Set();
    state.visibleSelectable = 0;
    state.selected.clear();
    state.search = '';
    state.fandom = '';
    state.coverage = 'all';
    state.page = 1;
    state.dataVersion += 1;
    state.details.clear();
    state.collectionChecks.clear();
    renderCoverage();
    if (el.search) el.search.value = '';
    populateFandoms();
    renderWorks();
    await loadWorks({ reportError: false });
    closeModal(el.clearModal);
    resetClearModal();
    setStatus('已清空全部记录。', 'success');
  } catch (error) {
    closeModal(el.clearModal);
    resetClearModal();
    setStatus(() => t('清空失败') + ' · ' + errorMessage(error), 'error');
  } finally {
    state.busy = false;
    if (el.clearModal) el.clearModal.dataset.busy = 'false';
    if (el.clearConfirm) el.clearConfirm.disabled = false;
    if (el.clearBack) el.clearBack.disabled = false;
    setButtonBusy(el.clearConfirm, false);
    updateControls();
  }
}

async function handleImportFile(file) {
  if (!file || state.busy) return;
  if (!/\.json$/i.test(file.name || '')) {
    setStatus('导入失败：请选择 .json 格式的版本化备份文件。', 'error');
    if (el.importFile) el.importFile.value = '';
    return;
  }
  state.busy = true;
  setButtonBusy(el.importButton, true);
  updateControls();
  setStatus(() => t('正在导入 {0}…', file.name), 'info');
  try {
    const result = await importFile(file);
    const added = toNonNegative(result && result.added);
    const duplicates = toNonNegative(result && result.duplicates);
    await loadWorks({ reportError: false });
    const total =
      result && typeof result.total !== 'undefined' && result.total !== null
        ? toNonNegative(result.total)
        : state.works.length;
    setStatus(
      () => [t('导入完成'), t('新增') + ' ' + formatCount(added),
        t('重复') + ' ' + formatCount(duplicates), t('总记录') + ' ' + formatCount(total)].join(' · '),
      'success',
    );
  } catch (error) {
    setStatus(() => t('导入失败') + ' · ' + errorMessage(error), 'error');
  } finally {
    if (el.importFile) el.importFile.value = '';
    state.busy = false;
    setButtonBusy(el.importButton, false);
    updateControls();
  }
}

function handleImportChange(event) {
  const input = event.target;
  const file = input && input.files && input.files[0];
  if (file) {
    handleImportFile(file);
  } else if (input) {
    input.value = '';
  }
}

function collectExportIds() {
  const hasFilter = state.search.trim() !== '' || state.fandom !== '' || state.coverage !== 'all';
  const ids = state.visible.map(workIdOf).filter((id) => id !== '');
  return {
    hasFilter,
    ids: hasFilter ? ids : undefined,
    visibleCount: state.visible.length,
    idsComplete: ids.length === state.visible.length,
  };
}

async function handleExport(button, format) {
  if (state.busy) return;
  if (state.works.length === 0) {
    setStatus('还没有可导出的作品记录。', 'error');
    return;
  }
  const { hasFilter, ids, visibleCount, idsComplete } = collectExportIds();
  if (visibleCount === 0) {
    setStatus('当前筛选结果为空，没有可导出的记录。', 'error');
    return;
  }
  if (hasFilter && !idsComplete) {
    setStatus('部分筛选结果缺少 work_id，无法按筛选条件导出。', 'error');
    return;
  }
  state.busy = true;
  setButtonBusy(button, true);
  updateControls();
  const label = format.toUpperCase();
  setStatus(() => t('正在准备 {0} 导出…', label), 'info');
  try {
    if (format === 'json') {
      await exportWorks('json', ids);
    } else {
      await exportWorks('csv', ids);
    }
    setStatus(
      hasFilter
        ? () => t('已开始导出筛选结果 {0}（{1} 条）。', label, formatCount(visibleCount))
        : () => t('{0} 导出已开始，请查看浏览器下载。', label),
      'success',
    );
  } catch (error) {
    setStatus(() => t('导出失败') + ' · ' + errorMessage(error), 'error');
  } finally {
    state.busy = false;
    setButtonBusy(button, false);
    updateControls();
  }
}

async function handleRefresh() {
  if (state.busy) return;
  state.busy = true;
  setButtonBusy(el.refresh, true);
  updateControls();
  setStatus('正在刷新作品列表…', 'info');
  try {
    const ok = await loadWorks({ reportError: false });
    setStatus(ok ? '作品列表已刷新。' : '刷新失败：无法读取作品列表。', ok ? 'success' : 'error');
  } catch (error) {
    setStatus(() => t('刷新失败') + ' · ' + errorMessage(error), 'error');
  } finally {
    state.busy = false;
    setButtonBusy(el.refresh, false);
    updateControls();
  }
}

function bindEvents() {
  on(el.search, 'input', handleSearchInput);
  on(el.fandom, 'change', handleFandomChange);
  on(el.selectAll, 'change', handleSelectAll);
  on(el.deleteSelected, 'click', openDeleteModal);
  on(el.deleteCancel, 'click', () => closeModal(el.deleteModal));
  on(el.deleteConfirm, 'click', confirmDelete);
  on(el.clearAll, 'click', openClearModal);
  on(el.clearCancel, 'click', () => closeModal(el.clearModal));
  on(el.clearNext, 'click', showClearStepTwo);
  on(el.clearBack, 'click', showClearStepOne);
  on(el.clearConfirm, 'click', confirmClear);
  on(el.importButton, 'click', () => {
    if (el.importFile) el.importFile.click();
  });
  on(el.importFile, 'change', handleImportChange);
  on(el.exportJson, 'click', () => handleExport(el.exportJson, 'json'));
  on(el.exportCsv, 'click', () => handleExport(el.exportCsv, 'csv'));
  on(el.refresh, 'click', handleRefresh);
  on(el.pagePrev, 'click', () => {
    if (state.busy || state.page <= 1) return;
    state.page -= 1;
    renderWorks();
  });
  on(el.pageNext, 'click', () => {
    if (state.busy || state.page >= state.totalPages) return;
    state.page += 1;
    renderWorks();
  });
  on(el.detailClose, 'click', () => closeModal(el.detailModal));
  on(el.detailDone, 'click', () => closeModal(el.detailModal));
  setupModalDismissal();
}

async function init() {
  observeFailures(renderFailures);
  bindEvents();
  updateControls();
  await loadWorks();
  updateControls();
}

setupLanguage(() => {
  populateFandoms();
  renderCoverage();
  renderWorks();
  el.status.textContent = statusText();
  if (state.activeModal === el.detailModal) openDetail(state.detailRecord);
  if (state.activeModal === el.deleteModal) openDeleteModal();
  if (state.activeModal === el.clearModal) el.clearTotal.textContent = formatCount(state.works.length);
});

init().catch((error) => {
  setStatus(() => t('初始化失败') + ' · ' + errorMessage(error), 'error');
  updateControls();
});
